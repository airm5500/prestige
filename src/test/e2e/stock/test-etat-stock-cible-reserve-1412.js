/* PLAN DU 14/12, POINT 3 : ETAT DE STOCK, CHOIX DU STOCK COMPARE (RAYON OU RESERVE) ET SUGGESTION SUR LA RESERVE.
 *
 * « permettre de faire une suggestion sur les produits réserve dont le stock réserve est selon une valeur qu'on
 * saisira ; menu état de stock : ajouter un choix sur le stock qu'on veut chercher, rayon ou réserve ».
 * L'ecran filtrait toujours le stock RAYON (« Filtre stock » + « Qte.Stock »). Le choix « Stock comparé : Rayon /
 * Réserve » applique le meme filtre au stock de reserve (produits geres en reserve) ; « Créer suggestion » reprend
 * le resultat, quantite = seuil reserve - stock reserve (au moins 1).
 *
 * Jeu d'essai : quatre produits sans reserve au depart, geres en reserve le temps du test (bool_RESERVE), lignes de
 * reserve marquees ZZAUDIT-RSV : A rayon 2 / reserve 3 / seuil reserve 10 ; B rayon 9 / reserve 0 / seuil 6 ;
 * C rayon 4 / reserve 12 / seuil 8 ; D rayon 0, SANS ligne de reserve.
 *  1. ecran : liste « Stock comparé » presente, « Rayon » par defaut ; choix « Réserve », « Inferieur ou egal a », 5,
 *     Entree : total de la grille = base (requete de reference) ; A et B retenus, C et D non ;
 *  2. rapprochement ecran / base : rayon, reserve et total de A et B dans la grille = base ;
 *  3. cas varies par l'API de la liste : 5 operateurs x valeurs (0, 3, 5, 12 et 8 tirees avec graine) x 2 cibles :
 *     total = base, appartenance de A, B, C, D = regle ; cible rayon inchangee (meme total qu'avant) ;
 *  4. export CSV et edition « Imprimer (réserve) » avec la cible : memes produits que la grille, critere rappele ;
 *  5. « Créer suggestion » depuis l'ecran (recherche du CIP de A, cible reserve <= 5) : une suggestion, une ligne,
 *     quantite 7 (10 - 3) ; recherche du CIP de C : « Aucun produit », rien de cree (bilan avant / apres) ;
 *  6. ergonomie : a 1280 x 600, la liste « Stock comparé » est dans la fenetre et recoit le clic ;
 *  7. tout est retire : lignes de reserve, bool_RESERVE et seuils remis, suggestions et liens fournisseur crees.
 * Lancement seul : BASE=... E2E_BASE_LIBRE=1 node src/test/e2e/stock/test-etat-stock-cible-reserve-1412.js
 */
const C = require('../audits/commun');
const V = require('../outils/vues');
const { ok, q, exec } = C;

const MARQUE_RSV = 'ZZAUDIT-RSV-';
const debut = q('SELECT NOW() - INTERVAL 1 SECOND');
let produits = [];
const sauvegarde = [];

function poser() {
  const filtre = " AND f.lg_GROSSISTE_ID IS NOT NULL AND COALESCE(f.bool_RESERVE, 0) = 0 AND NOT EXISTS (SELECT 1 FROM t_type_stock_famille t"
    + " WHERE t.lg_FAMILLE_ID = f.lg_FAMILLE_ID AND t.lg_TYPE_STOCK_ID = '2')";
  const jeu = [{ n: 'A', rayon: 2, reserve: 3, seuil: 10 }, { n: 'B', rayon: 9, reserve: 0, seuil: 6 },
    { n: 'C', rayon: 4, reserve: 12, seuil: 8 }, { n: 'D', rayon: 0, reserve: null, seuil: 5 }];
  produits = jeu.map((j, i) => Object.assign(C.produit(i, j.rayon, filtre), j));
  produits.forEach((p, i) => {
    sauvegarde.push([p.id, q(`SELECT CONCAT_WS('|', IFNULL(bool_RESERVE, 'NULL'), IFNULL(int_SEUIL_RESERVE, 'NULL')) FROM t_famille WHERE lg_FAMILLE_ID = '${p.id}'`)]);
    p.cip = q(`SELECT int_CIP FROM t_famille WHERE lg_FAMILLE_ID = '${p.id}'`);
    exec(`UPDATE t_famille SET bool_RESERVE = 1, int_SEUIL_RESERVE = ${p.seuil} WHERE lg_FAMILLE_ID = '${p.id}'`);
    if (p.reserve !== null) {
      exec("INSERT INTO t_type_stock_famille (lg_TYPE_STOCK_FAMILLE_ID, lg_FAMILLE_ID, lg_TYPE_STOCK_ID, lg_EMPLACEMENT_ID, str_NAME, str_DESCRIPTION,"
        + ` dt_CREATED, dt_UPDATED, str_STATUT, int_NUMBER) VALUES ('${MARQUE_RSV}${i}', '${p.id}', '2', '1', 'Stock reserve', 'ZZAUDIT', NOW(), NOW(), 'enable', ${p.reserve})`);
    }
  });
}
function retirer() {
  const ids = C.liste(produits.map((p) => p.id));
  exec(`DELETE FROM t_type_stock_famille WHERE lg_TYPE_STOCK_FAMILLE_ID LIKE '${MARQUE_RSV}%'`);
  sauvegarde.forEach(([id, v]) => { const [b, s] = v.split('|');
    exec(`UPDATE t_famille SET bool_RESERVE = ${b}, int_SEUIL_RESERVE = ${s} WHERE lg_FAMILLE_ID = '${id}'`); });
  if (produits.length) {
    exec(`DELETE FROM t_suggestion_order_details WHERE lg_FAMILLE_ID IN (${ids}) AND dt_CREATED >= '${debut}';`
      + `DELETE s FROM t_suggestion_order s WHERE s.dt_CREATED >= '${debut}' AND NOT EXISTS (SELECT 1 FROM t_suggestion_order_details d WHERE d.lg_SUGGESTION_ORDER_ID = s.lg_SUGGESTION_ORDER_ID);`
      + `DELETE FROM t_famille_grossiste WHERE lg_FAMILLE_ID IN (${ids}) AND dt_CREATED >= '${debut}';`);
  }
}

/* reference en base : meme definition que la liste (produit actif, stock de l'emplacement 1) ; cible reserve :
   produit gere en reserve avec une ligne de reserve active, comparee a son int_NUMBER */
const OPS = { LESS: '<', MORE: '>', EQUAL: '=', LESSOREQUAL: '<=', MOREOREQUAL: '>=' };
function totalBase(cible, op, valeur) {
  const comp = (col) => (OPS[op] ? ` AND ${col} ${OPS[op]} ${valeur}` : '');
  if (cible === 'RESERVE') {
    return Number(q("SELECT COUNT(DISTINCT f.lg_FAMILLE_ID) FROM t_famille f JOIN t_famille_stock fs ON fs.lg_FAMILLE_ID = f.lg_FAMILLE_ID AND fs.lg_EMPLACEMENT_ID = '1'"
      + " JOIN t_type_stock_famille r ON r.lg_FAMILLE_ID = f.lg_FAMILLE_ID AND r.lg_TYPE_STOCK_ID = '2' AND r.lg_EMPLACEMENT_ID = '1' AND r.str_STATUT = 'enable'"
      + " WHERE f.str_STATUT = 'enable' AND f.bool_RESERVE = 1" + comp('r.int_NUMBER')));
  }
  return Number(q("SELECT COUNT(DISTINCT f.lg_FAMILLE_ID) FROM t_famille f JOIN t_famille_stock fs ON fs.lg_FAMILLE_ID = f.lg_FAMILLE_ID AND fs.lg_EMPLACEMENT_ID = '1'"
    + " JOIN t_type_stock_famille t ON t.lg_FAMILLE_ID = f.lg_FAMILLE_ID AND t.lg_TYPE_STOCK_ID = '1'"
    + " WHERE f.str_STATUT = 'enable'" + comp('fs.int_NUMBER_AVAILABLE')));
}
const regle = (op, v, s) => ({ LESS: s < v, MORE: s > v, EQUAL: s === v, LESSOREQUAL: s <= v, MOREOREQUAL: s >= v })[op];

(async () => {
  const { b, p, api, erreurs } = await C.connecter();
  try {
    C.parametre('AFFICHER_STOCK', '1');
    poser();
    const [A, B, Cc, D] = produits;
    ok('0. Jeu d\'essai : 4 produits geres en reserve (A 3, B 0, C 12, D sans ligne), seuils reserve poses',
      q(`SELECT COUNT(*) FROM t_type_stock_famille WHERE lg_TYPE_STOCK_FAMILLE_ID LIKE '${MARQUE_RSV}%'`) === '3', produits.map((x) => x.cip).join(','));

    /* 1. ecran */
    await p.setViewportSize({ width: 1280, height: 600 });
    await p.evaluate(() => testextjs.app.getController('App').onRedirectTo('etatstock', {}));
    await p.waitForFunction(() => Ext.ComponentQuery.query('etatstock').length > 0 && !Ext.ComponentQuery.query('etatstock')[0].getStore().isLoading(), null, { timeout: 60000 });
    await p.waitForTimeout(1500);
    const liste = await p.evaluate(() => { const c = Ext.ComponentQuery.query('etatstock combobox#stockCible')[0];
      if (!c || !c.isVisible(true)) { return null; } const r = c.el.dom.getBoundingClientRect(); const e = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2);
      return { valeur: c.getValue(), texte: c.getRawValue(), dedans: r.left >= 0 && r.right <= innerWidth && r.bottom <= innerHeight, recoit: !!e && c.el.dom.contains(e) }; });
    ok('1. Liste « Stock comparé » présente, « Rayon » par défaut', !!liste && liste.valeur === 'RAYON', JSON.stringify(liste));
    ok('6. [1280x600] la liste « Stock comparé » est dans la fenêtre et reçoit le clic', !!liste && liste.dedans && liste.recoit, JSON.stringify(liste));
    if (!liste) { throw new Error('liste « Stock comparé » absente (ancien code)'); }
    /* contre-verification Codex : changer de cible depuis la page 2 doit repartir de la page 1 */
    await V.cliquer(p, 'etatstock pagingtoolbar button[itemId=next]');
    await p.waitForFunction(() => { const s = Ext.ComponentQuery.query('etatstock')[0].getStore(); return !s.isLoading() && s.currentPage === 2; }, null, { timeout: 30000 });
    await V.choisir(p, 'etatstock combobox#stockCible', 'Réserve');
    await V.choisir(p, 'etatstock combobox#str_TYPE_TRANSACTION', 'Inferieur ou egal a');
    const charge = p.waitForResponse((r) => /\/etat-stock\?/.test(r.url()) && /stock_cible=RESERVE/.test(r.url()), { timeout: 60000 }).catch(() => null);
    await V.cliquer(p, 'etatstock textfield#int_NUMBER');
    await p.keyboard.press('Control+A'); await p.keyboard.type('5', { delay: 30 }); await p.keyboard.press('Enter');
    const rep = await charge;
    await p.waitForFunction(() => !Ext.ComponentQuery.query('etatstock')[0].getStore().isLoading(), null, { timeout: 60000 });
    const grille = await p.evaluate(() => { const s = Ext.ComponentQuery.query('etatstock')[0].getStore(); return { total: s.getTotalCount(), lignes: s.getCount(), page: s.currentPage, taille: s.pageSize }; });
    const ref = totalBase('RESERVE', 'LESSOREQUAL', 5);
    ok('1. Réserve <= 5 à l\'écran : total de la grille = base', !!rep && grille.total === ref, JSON.stringify({ grille, ref }));
    ok('1. Recherche lancée depuis la page 2 : retour en page 1, lignes affichées (pas de grille vide avec un total positif)',
      grille.page === 1 && grille.lignes === Math.min(ref, grille.taille) && /start=0/.test(rep ? rep.url() : ''), JSON.stringify({ grille, url: rep && rep.url().slice(-120) }));

    const ligne = async (prod) => { const r = await api('GET', `../api/v1/etat-stock?search_value=${prod.cip}&stock_cible=RESERVE&str_TYPE_TRANSACTION=LESSOREQUAL&int_NUMBER=5&limit=50`);
      return (r.results || []).find((x) => x.lg_FAMILLE_ID === prod.id) || null; };
    const la = await ligne(A), lb = await ligne(B), lc = await ligne(Cc), ld = await ligne(D);
    ok('1. A (réserve 3) et B (0) retenus ; C (12) et D (sans réserve) écartés', !!la && !!lb && !lc && !ld, JSON.stringify([!!la, !!lb, !!lc, !!ld]));

    /* 2. rapprochement */
    const base = (prod) => q(`SELECT CONCAT_WS('|', fs.int_NUMBER_AVAILABLE, IFNULL(r.int_NUMBER, 0), fs.int_NUMBER_AVAILABLE + IFNULL(r.int_NUMBER, 0)) FROM t_famille_stock fs`
      + ` LEFT JOIN t_type_stock_famille r ON r.lg_FAMILLE_ID = fs.lg_FAMILLE_ID AND r.lg_TYPE_STOCK_ID = '2' AND r.lg_EMPLACEMENT_ID = '1' WHERE fs.lg_FAMILLE_ID = '${prod.id}' AND fs.lg_EMPLACEMENT_ID = '1'`);
    const vue = (l) => l ? [l.int_NUMBER, l.int_NUMBER_RESERVE, l.int_NUMBER_TOTAL].join('|') : '';
    ok('2. Rayon, réserve et total de A et B : liste = base', vue(la) === base(A) && vue(lb) === base(B), vue(la) + ' / ' + base(A) + ' ; ' + vue(lb) + ' / ' + base(B));

    /* 3. cas varies */
    let graine = 20261214; const hasard = () => { graine = (graine * 1103515245 + 12345) % 2147483648; return graine; };
    const valeurs = [0, 3, 5, 12, ...Array.from({ length: 8 }, () => hasard() % 20)];
    const ecarts = [];
    for (const cible of ['RESERVE', 'RAYON']) {
      for (const op of Object.keys(OPS)) {
        for (const v of valeurs) {
          const r = await api('GET', `../api/v1/etat-stock?stock_cible=${cible}&str_TYPE_TRANSACTION=${op}&int_NUMBER=${v}&limit=1`);
          if (Number(r.total) !== totalBase(cible, op, v)) { ecarts.push(`${cible} ${op} ${v} : ${r.total} / ${totalBase(cible, op, v)}`); }
          if (cible === 'RESERVE' && (op === 'LESSOREQUAL' || op === 'MORE') && v % 2 === 0) {
            for (const prod of produits) {
              const x = await api('GET', `../api/v1/etat-stock?search_value=${prod.cip}&stock_cible=RESERVE&str_TYPE_TRANSACTION=${op}&int_NUMBER=${v}&limit=50`);
              const present = (x.results || []).some((l) => l.lg_FAMILLE_ID === prod.id);
              const attendu = prod.reserve !== null && regle(op, v, prod.reserve);
              if (present !== attendu) { ecarts.push(`${prod.n} ${op} ${v} : ${present}`); }
            }
          }
        }
      }
    }
    ok(`3. ${2 * 5 * valeurs.length} combinaisons cible x opérateur x valeur : total = base, appartenance = règle`, ecarts.length === 0, ecarts.slice(0, 6).join(' ; '));

    /* 4. export et edition */
    const csv = await p.evaluate(async (u) => (await fetch(u)).text(), `../api/v1/etat-stock/export/csv?search_value=${A.cip}&stock_cible=RESERVE&str_TYPE_TRANSACTION=LESSOREQUAL&int_NUMBER=5`);
    const csvC = await p.evaluate(async (u) => (await fetch(u)).text(), `../api/v1/etat-stock/export/csv?search_value=${Cc.cip}&stock_cible=RESERVE&str_TYPE_TRANSACTION=LESSOREQUAL&int_NUMBER=5`);
    ok('4. Export CSV avec la cible : A présent avec sa réserve, C absent', csv.includes(A.cip) && csv.split(/\r?\n/).some((l) => l.startsWith(A.cip) && l.split(';')[9] === String(A.reserve)) && !csvC.includes(Cc.cip),
      csv.split(/\r?\n/).slice(0, 2).join(' / '));
    const pdf = await p.evaluate(async (u) => { const r = await fetch(u); return { statut: r.status, type: r.headers.get('content-type') }; },
      `../api/v1/etat-stock/pdf-reserve?search_value=${A.cip}&stock_cible=RESERVE&str_TYPE_TRANSACTION=LESSOREQUAL&int_NUMBER=5`);
    ok('4. Édition « Imprimer (réserve) » avec la cible : PDF servi', pdf.statut === 200 && /pdf/.test(pdf.type || ''), JSON.stringify(pdf));

    /* 5. suggestion depuis l'ecran */
    const avant = q(`SELECT COUNT(*) FROM t_suggestion_order WHERE dt_CREATED >= '${debut}'`);
    const chercher = async (cip) => {
      const r = p.waitForResponse((x) => /\/etat-stock\?/.test(x.url()), { timeout: 60000 }).catch(() => null);
      await V.cliquer(p, 'etatstock textfield#rechecher');
      await p.keyboard.press('Control+A'); await p.keyboard.type(cip, { delay: 20 }); await p.keyboard.press('Enter');
      await r; await p.waitForTimeout(800);
    };
    await chercher(A.cip);
    await V.cliquer(p, 'etatstock button#creerSuggestion');
    await V.attendreMessage(p, 'suggestion', 10000);
    const fin = p.waitForResponse((x) => /create-suggestion/.test(x.url()), { timeout: 60000 }).catch(() => null);
    await V.repondre(p, 'yes');
    const cree = await fin;
    const corps = cree ? await cree.json().catch(() => ({})) : {};
    await p.waitForTimeout(800);
    if (await V.texteMessage(p)) { await V.repondre(p, 'ok').catch(() => {}); }
    const lignes = q(`SELECT IFNULL(GROUP_CONCAT(CONCAT(d.lg_FAMILLE_ID = '${A.id}', ':', d.int_NUMBER)), '') FROM t_suggestion_order_details d JOIN t_suggestion_order s ON s.lg_SUGGESTION_ORDER_ID = d.lg_SUGGESTION_ORDER_ID WHERE s.dt_CREATED >= '${debut}'`);
    ok('5. « Créer suggestion » (A, réserve <= 5) : une suggestion, une ligne pour A, quantité 7 (10 - 3)',
      String(corps.success) === '1' && q(`SELECT COUNT(*) FROM t_suggestion_order WHERE dt_CREATED >= '${debut}'`) === String(Number(avant) + 1) && lignes === '1:7', JSON.stringify(corps) + ' / ' + lignes);
    await chercher(Cc.cip);
    const vide = await p.evaluate(() => Ext.ComponentQuery.query('etatstock')[0].getStore().getTotalCount());
    await V.cliquer(p, 'etatstock button#creerSuggestion');
    const msg = await V.attendreMessage(p, 'Aucun produit', 8000);
    if (await V.texteMessage(p)) { await V.repondre(p, 'ok').catch(() => {}); }
    ok('5. C (réserve 12 > 5) : grille vide, « Aucun produit », aucune suggestion de plus (bilan)',
      vide === 0 && !!msg && q(`SELECT COUNT(*) FROM t_suggestion_order WHERE dt_CREATED >= '${debut}'`) === String(Number(avant) + 1), JSON.stringify({ vide, msg }));
    ok('Aucune erreur JavaScript', erreurs.length === 0, erreurs.join(' | '));
  } catch (x) {
    ok('Parcours sans exception', false, x.stack);
  } finally {
    await Promise.race([b.close().catch(() => {}), new Promise((r) => setTimeout(r, 15000))]);
    retirer();
    C.nettoyer();
    ok('7. Jeu d\'essai retiré (lignes de réserve, suggestions)', q(`SELECT COUNT(*) FROM t_type_stock_famille WHERE lg_TYPE_STOCK_FAMILLE_ID LIKE '${MARQUE_RSV}%'`) === '0'
      && q(`SELECT COUNT(*) FROM t_suggestion_order WHERE dt_CREATED >= '${debut}' AND lg_SUGGESTION_ORDER_ID IN (SELECT lg_SUGGESTION_ORDER_ID FROM t_suggestion_order_details WHERE lg_FAMILLE_ID IN (${C.liste(produits.map((x) => x.id))}))`) === '0');
  }
  process.exit(C.bilan() ? 1 : 0);
})();
