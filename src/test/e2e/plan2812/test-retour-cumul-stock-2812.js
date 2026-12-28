/* RETOUR FOURNISSEUR : DEUX LIGNES DU MEME PRODUIT NE RENDENT JAMAIS LE STOCK NEGATIF (28/12).
 * Une ligne par motif et par lot : le controle du stock a la validation comparait chaque ligne seule. Meme chemin que
 * l'ecran (new, add-item, update-item, produit/validerretourfour).
 *  - 2 lignes de 4 et 3 pour 5 en stock : refus STOCK_INSUFFISANT, total du produit indique, rien ne sort, aucun
 *    mouvement, retour toujours en saisie ;
 *  - 7 en stock : les deux lignes sortent (7 -> 0), un mouvement par ligne, quantites et stocks enchaines.
 * Jeu d'essai retire ; stock remis.
 */
const { chromium } = require('playwright-core');
const ENV_E2E = require('../outils/poste');
const { execFileSync } = require('child_process');
const res = [];
function ok(n, c, d) { res.push(!!c); console.log((c ? 'PASS' : 'FAIL') + '  ' + n + (d !== undefined ? '  [' + String(d).slice(0, 300) + ']' : '')); }
const q = (s) => execFileSync('mariadb', [...ENV_E2E.MARIADB, '--default-character-set=utf8mb4', ENV_E2E.BASE, '-sN', '-e', s], { encoding: 'utf8' }).replace(/\r/g, '').trim();
const NOTE = 'E2E-RETOUR-CUMUL';
const [BL, PRODUIT] = q("SELECT CONCAT_WS('|', b.lg_BON_LIVRAISON_ID, d.lg_FAMILLE_ID) FROM t_bon_livraison b"
  + ' JOIN t_order o ON o.lg_ORDER_ID = b.lg_ORDER_ID JOIN t_bon_livraison_detail d ON d.lg_BON_LIVRAISON_ID = b.lg_BON_LIVRAISON_ID'
  + " JOIN t_famille_stock s ON s.lg_FAMILLE_ID = d.lg_FAMILLE_ID AND s.lg_EMPLACEMENT_ID = '1' AND s.str_STATUT = 'enable'"
  + " WHERE b.str_STATUT = 'is_Closed' AND d.int_QTE_RECUE >= 10"
  + ' AND NOT EXISTS (SELECT 1 FROM t_retour_fournisseur_detail x WHERE x.bonLivraisonDetail_id = d.lg_BON_LIVRAISON_DETAIL)'
  + ' ORDER BY b.dt_CREATED DESC LIMIT 1').split('|');
const MOTIFS = q("SELECT lg_MOTIF_RETOUR FROM t_motif_retour WHERE str_STATUT = 'enable' ORDER BY lg_MOTIF_RETOUR LIMIT 2").split('\n');
const OU = `WHERE lg_FAMILLE_ID = '${PRODUIT}' AND lg_EMPLACEMENT_ID = '1' AND str_STATUT = 'enable'`;
const STOCK0 = q(`SELECT CONCAT(int_NUMBER_AVAILABLE, '|', int_NUMBER) FROM t_famille_stock ${OU} LIMIT 1`).split('|');
const LOTS0 = q(`SELECT lg_LOT_ID, IFNULL(current_stock, 'NULL') FROM t_lot WHERE lg_FAMILLE_ID = '${PRODUIT}'`).split('\n').filter(Boolean).map((l) => l.split('\t'));
const stock = () => Number(q(`SELECT int_NUMBER_AVAILABLE FROM t_famille_stock ${OU} LIMIT 1`));
const fixer = (n, m) => q(`UPDATE t_famille_stock SET int_NUMBER_AVAILABLE = ${n}, int_NUMBER = ${m === undefined ? n : m} ${OU}`);
const retours = () => q(`SELECT IFNULL(GROUP_CONCAT(QUOTE(lg_RETOUR_FRS_ID)), "''") FROM t_retour_fournisseur WHERE str_COMMENTAIRE = '${NOTE}'`);
const lignes = () => q(`SELECT IFNULL(GROUP_CONCAT(QUOTE(lg_RETOUR_FRS_DETAIL)), "''") FROM t_retour_fournisseur_detail WHERE lg_RETOUR_FRS_ID IN (${retours()})`);
const mouvements = () => q(`SELECT qteMvt, qteDebut, qteFinale FROM HMvtProduit WHERE pkey IN (${lignes()}) ORDER BY qteDebut DESC`).split('\n').filter(Boolean).map((l) => l.split('\t').map(Number));
function retirer() {
  const r = retours(), d = lignes();
  q(`DELETE FROM HMvtProduit WHERE pkey IN (${d});
    DELETE FROM notification_client WHERE notification_id IN (SELECT id FROM notification WHERE entity_ref IN (${r}));
    DELETE FROM notification WHERE entity_ref IN (${r});
    DELETE FROM t_retour_fournisseur_historique WHERE lg_RETOUR_FRS_ID IN (${r});
    DELETE FROM t_retour_fournisseur_detail WHERE lg_RETOUR_FRS_ID IN (${r});
    DELETE FROM t_retour_fournisseur WHERE lg_RETOUR_FRS_ID IN (${r});`);
}

(async () => {
  let b = null;
  try {
    ok('Jeu d\'essai : BL clos, produit reçu en 10 boîtes ou plus, deux motifs', !!PRODUIT && MOTIFS.length === 2, BL);
    retirer();
    fixer(7);
    b = await ENV_E2E.lancer(chromium);
    const p = await (await b.newContext()).newPage();
    const api = (u, c) => p.evaluate(async ([u, c]) => { const r = await fetch(u, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(c) });
      const t = await r.text(); try { return JSON.parse(t); } catch (e) { return { brut: r.status + ' ' + t.slice(0, 120) }; } }, ['../api/v1/' + u, c]);
    await p.goto(process.env.BASE + '/security/index.html', { waitUntil: 'domcontentloaded' });
    await p.fill('#str_login', ENV_E2E.LOGIN); await p.fill('#str_password', 'e2etest'); await p.click('#login');
    await p.waitForURL('**/general/**', { timeout: 60000 });

    const n = await api('retourfournisseur/new', { blId: BL, strCOMMENTAIRE: NOTE, items: [{ produitId: PRODUIT, lgMOTIFRETOUR: MOTIFS[0], intNUMBERRETURN: 4 }] });
    const id = n.data && n.data.lgRETOURFRSID;
    const a = await api('retourfournisseur/add-item', { lgRETOURFRSID: id, produitId: PRODUIT, lgMOTIFRETOUR: MOTIFS[1], intNUMBERRETURN: 3 });
    ok('Retour préparé : même produit, 4 et 3 boîtes sous deux motifs (7 en stock)', n.success && a.success, JSON.stringify([n.msg, a.msg]));
    fixer(5);
    const v = await api('produit/validerretourfour', { ref: id, refTwo: '', description: NOTE });
    ok('5 en stock pour 7 à retourner : validation refusée, stock et total du produit indiqués', v.success === false && v.code === 'STOCK_INSUFFISANT' && /5 en stock/.test(v.msg) && /7 à retourner/.test(v.msg), JSON.stringify(v));
    ok('Rien n\'est sorti : stock 5, aucun mouvement, retour toujours en saisie', stock() === 5 && mouvements().length === 0
      && q(`SELECT str_STATUT FROM t_retour_fournisseur WHERE lg_RETOUR_FRS_ID = '${id}'`) === 'is_Process', 'stock ' + stock() + ' ' + JSON.stringify(mouvements()));
    if (v.success === false) {
      fixer(7);
      const w = await api('produit/validerretourfour', { ref: id, refTwo: '', description: NOTE });
      const m = mouvements();
      ok('7 en stock : validé, 7 → 0, un mouvement par ligne, stocks enchaînés', w.success === true && stock() === 0 && m.length === 2
        && m[0][0] + m[1][0] === 7 && m[0][1] === 7 && m[0][2] === m[1][1] && m[1][2] === 0, JSON.stringify(m));
    }
  } catch (x) {
    ok('Parcours sans exception', false, x.stack);
  } finally {
    if (b) { await b.close(); }
    retirer();
    fixer(STOCK0[0], STOCK0[1]);
    LOTS0.forEach(([l, s]) => q(`UPDATE t_lot SET current_stock = ${s} WHERE lg_LOT_ID = '${l}'`));
    ok('Jeu d\'essai retiré, stock et lots remis', retours() === "''" && String(stock()) === STOCK0[0]);
  }
  const ko = res.filter((c) => !c).length;
  console.log('\n' + (res.length - ko) + '/' + res.length + (ko ? ' ECHEC' : ' OK'));
  process.exit(ko ? 1 : 0);
})();
