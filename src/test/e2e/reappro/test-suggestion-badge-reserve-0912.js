/* DEMANDE DU 09/12, POINT 2 : BADGE « RÉSERVE » APRÈS LE NOM, DANS LA SUGGESTION.
 *
 * Un produit qui a du stock en réserve (t_type_stock_famille, type 2, emplacement de l'officine) porte, après son nom
 * (et après sa classe ABC s'il en a une), un badge « Réserve » ; l'info-bulle du badge donne la quantité. Un produit
 * sans réserve, ou dont la réserve est à 0, n'a pas de badge.
 *
 * Jeu d'essai (retiré à la fin) : une suggestion de 6 produits pris tels quels dans la base, quantités suggérées
 * différentes : réserve à 1, réserve d'au moins 20, réserve > 0 avec une classe ABC, réserve > 0 sans classe, ligne
 * de réserve à 0, aucune ligne de réserve. Les stocks ne sont pas touchés.
 * Vrai chemin : connexion, menu « Suggestion de reappro. », recherche de la référence au clavier, icône « Modifier »,
 * badge lu dans la cellule et info-bulle lue au survol.
 * Contrôles :
 *  - rapprochement ligne par ligne : badge affiché <=> réserve en base > 0 ; quantité du badge = réserve en base =
 *    colonne RES ; badge placé après le nom (et après la classe ABC) ;
 *  - ergonomie : badge lisible (texte non vide, sur la même ligne que le nom), info-bulle au survol ;
 *  - bilan : suggestion inchangée (produits, quantités), stocks réserve et rayon inchangés ; aucune erreur JavaScript.
 * Lancement seul : node src/test/e2e/reappro/test-suggestion-badge-reserve-0912.js
 */
const { chromium } = require('playwright-core');
const ENV_E2E = require('../outils/poste');
const { execFileSync } = require('child_process');
const { connexion, ouvrirMenu, cliquer } = require('../outils/vues');
const res = [];
function ok(n, c, d) { res.push({ n, c: !!c }); console.log((c ? 'PASS' : 'FAIL') + '  ' + n + (d !== undefined ? '  [' + String(d).slice(0, 600) + ']' : '')); }
const sql = (s) => execFileSync('mariadb', [...ENV_E2E.MARIADB, '--raw', '--default-character-set=utf8mb4', ENV_E2E.BASE, '-sN'], { input: s, encoding: 'utf8', maxBuffer: 1 << 26 }).replace(/\r/g, '').trim();
const SUGG = 'E2E-SBR-SUGG', REF = 'E2E-SBR-REF', MARQUE = 'E2E-SBR-';

function nettoyer() {
  sql(`DELETE FROM t_suggestion_order_details WHERE lg_SUGGESTION_ORDER_ID = '${SUGG}'; DELETE FROM t_suggestion_order WHERE lg_SUGGESTION_ORDER_ID = '${SUGG}';`);
}

const RESERVE = "(SELECT COALESCE(SUM(t.int_NUMBER), 0) FROM t_type_stock_famille t WHERE t.lg_FAMILLE_ID = f.lg_FAMILLE_ID AND t.lg_EMPLACEMENT_ID = '1' AND t.lg_TYPE_STOCK_ID = '2' AND t.str_STATUT = 'enable')";
const LIGNES_RESERVE = "(SELECT COUNT(*) FROM t_type_stock_famille t WHERE t.lg_FAMILLE_ID = f.lg_FAMILLE_ID AND t.lg_EMPLACEMENT_ID = '1' AND t.lg_TYPE_STOCK_ID = '2')";
/* un produit actif, une seule ligne de stock officine, hors de toute suggestion ouverte, selon une condition */
function produit(condition, exclus) {
  const l = sql(`SELECT CONCAT_WS('|', f.lg_FAMILLE_ID, f.str_DESCRIPTION, IFNULL(f.lg_CLASSE_ABC_ID, ''), ${RESERVE}) FROM t_famille f
    JOIN t_famille_stock s ON s.lg_FAMILLE_ID = f.lg_FAMILLE_ID AND s.lg_EMPLACEMENT_ID = '1'
    WHERE f.str_STATUT = 'enable' AND f.int_CIP REGEXP '^[0-9]{6,13}$' AND CHAR_LENGTH(f.str_DESCRIPTION) BETWEEN 5 AND 40
    AND (SELECT COUNT(*) FROM t_famille_stock y WHERE y.lg_FAMILLE_ID = f.lg_FAMILLE_ID AND y.lg_EMPLACEMENT_ID = '1') = 1
    AND NOT EXISTS (SELECT 1 FROM t_suggestion_order_details d JOIN t_suggestion_order so ON so.lg_SUGGESTION_ORDER_ID = d.lg_SUGGESTION_ORDER_ID WHERE d.lg_FAMILLE_ID = f.lg_FAMILLE_ID AND so.str_STATUT <> 'is_Closed')
    AND ${condition} ${exclus.length ? 'AND f.lg_FAMILLE_ID NOT IN (' + exclus.map((x) => "'" + x + "'").join(',') + ')' : ''}
    ORDER BY f.str_DESCRIPTION LIMIT 1`);
  if (!l) { throw new Error('aucun produit pour : ' + condition); }
  const [id, description, classe, reserve] = l.split('|');
  return { id, description, classe, reserve: Number(reserve) };
}
const lettre = (c) => (c ? c.slice(c.lastIndexOf('_') + 1) : '');

let G, P = [];
const QTE = [1, 4, 0, 9, 2, 15];
function poser() {
  G = sql("SELECT lg_GROSSISTE_ID FROM t_grossiste WHERE str_STATUT = 'enable' ORDER BY str_LIBELLE LIMIT 1");
  const cas = [
    `${RESERVE} = 1`,
    `${RESERVE} >= 20`,
    `${RESERVE} > 0 AND f.lg_CLASSE_ABC_ID IS NOT NULL`,
    `${RESERVE} > 0 AND f.lg_CLASSE_ABC_ID IS NULL`,
    `${LIGNES_RESERVE} > 0 AND ${RESERVE} = 0`,
    `${LIGNES_RESERVE} = 0`
  ];
  for (const c of cas) { P.push(produit(c, P.map((x) => x.id))); }
  sql(`INSERT INTO t_suggestion_order (lg_SUGGESTION_ORDER_ID, str_REF, lg_GROSSISTE_ID, str_STATUT, dt_CREATED, dt_UPDATED) VALUES ('${SUGG}', '${REF}', '${G}', 'is_Process', NOW(), NOW());
    INSERT INTO t_suggestion_order_details (lg_SUGGESTION_ORDER_DETAILS_ID, lg_SUGGESTION_ORDER_ID, lg_GROSSISTE_ID, lg_FAMILLE_ID, int_NUMBER, int_PRICE, int_PRICE_DETAIL, int_PAF_DETAIL, dt_CREATED, dt_UPDATED, str_STATUT, b_falg) VALUES `
    + P.map((x, i) => `('${MARQUE}L${i}', '${SUGG}', '${G}', '${x.id}', ${QTE[i]}, 100, 150, 100, NOW(), NOW(), 'is_Process', 0)`).join(',') + ';');
}
const ids = () => P.map((x) => "'" + x.id + "'").join(',');
const empreinte = () => sql(`SELECT CONCAT_WS('|', (SELECT GROUP_CONCAT(CONCAT(lg_FAMILLE_ID, ':', int_NUMBER) ORDER BY lg_FAMILLE_ID) FROM t_suggestion_order_details WHERE lg_SUGGESTION_ORDER_ID = '${SUGG}'),
  (SELECT GROUP_CONCAT(CONCAT(lg_FAMILLE_ID, ':', lg_TYPE_STOCK_ID, ':', int_NUMBER) ORDER BY lg_FAMILLE_ID, lg_TYPE_STOCK_ID, lg_EMPLACEMENT_ID) FROM t_type_stock_famille WHERE lg_FAMILLE_ID IN (${ids()})),
  (SELECT GROUP_CONCAT(CONCAT(lg_FAMILLE_ID, ':', int_NUMBER_AVAILABLE) ORDER BY lg_FAMILLE_ID, lg_EMPLACEMENT_ID) FROM t_famille_stock WHERE lg_FAMILLE_ID IN (${ids()})))`);

(async () => {
  try { nettoyer(); poser(); } catch (e) { console.log('FATAL ' + e.message); try { nettoyer(); } catch (x) { /* rien */ } process.exit(1); }
  const empreinte0 = empreinte();
  const b = await ENV_E2E.lancer(chromium);
  const p = await (await b.newContext({ viewport: { width: 1280, height: 600 } })).newPage();
  await require('../support/question-nettoyage-suggestion').garder(p);
  const erreurs = []; p.on('pageerror', (e) => erreurs.push(e.message));

  try {
    await connexion(p, ENV_E2E.LOGIN, 'e2etest');
    await ouvrirMenu(p, 'GESTION DES COMMANDES', 'Suggestion de reappro.');
    await p.waitForFunction(() => Ext.getCmp('rechecher') && Ext.getCmp('rechecher').isVisible(true), null, { timeout: 60000 });
    await p.waitForTimeout(800);
    await cliquer(p, '#rechecher'); await p.keyboard.press('Control+A'); await p.keyboard.type(REF, { delay: 20 }); await p.keyboard.press('Enter');
    const rangee = p.locator('.x-grid-row').filter({ visible: true, hasText: REF }).first();
    await rangee.waitFor({ timeout: 30000 });
    await rangee.locator('[data-qtip="Modifier"]').first().click({ timeout: 10000 });
    await p.waitForFunction(() => { const g = Ext.getCmp('gridpanelSuggestionID'); return g && g.isVisible(true) && !g.getStore().isLoading() && g.getStore().getCount() > 0; }, null, { timeout: 60000 });
    await p.waitForTimeout(1500);

    const lignes = await p.evaluate(() => {
      const grid = Ext.getCmp('gridpanelSuggestionID'), v = grid.getView();
      const colNom = grid.columns.find((c) => c.dataIndex === 'str_FAMILLE_NAME'), colRes = grid.columns.find((c) => c.dataIndex === 'int_STOCK_RESERVE');
      return grid.getStore().getRange().map((r, i) => {
        const n = v.getNode(i), td = n && n.querySelector('.x-grid-cell-' + colNom.getItemId()), tdRes = n && n.querySelector('.x-grid-cell-' + colRes.getItemId());
        const badge = td && td.querySelector('.badge-reserve'), abc = td && td.querySelector('.classe-abc');
        const html = td ? td.innerHTML : '';
        /* grille plus haute que l'ecran : la LIGNE est amenee a la vue (grille et page defilent, comme a la molette) ; la
           cellule, elle, n'est jamais defilee (un scrollIntoView du badge ferait apparaitre un badge coupe) */
        if (n) { n.scrollIntoView({ block: 'center' }); }
        const rb = badge ? badge.getBoundingClientRect() : null, rt = td ? td.querySelector('.x-grid-cell-inner').getBoundingClientRect() : null;
        return { id: r.get('lg_FAMILLE_ID'), texte: td ? td.textContent.replace(/\s+/g, ' ').trim() : null, badge: badge ? badge.textContent.trim() : null,
          quantite: badge ? badge.getAttribute('data-reserve') : null, bulle: badge ? badge.getAttribute('data-qtip') : null,
          apresClasse: badge && abc ? html.indexOf('badge-reserve') > html.indexOf('classe-abc') : null,
          res: tdRes ? tdRes.textContent.replace(/\s/g, '') : null,
          /* badge entier dans la cellule : ni coupe ni cache par la colonne suivante, meme avec un nom long */
          memeLigne: rb && rt ? rb.top >= rt.top - 2 && rb.bottom <= rt.bottom + 2 && rb.width > 0 && rb.left >= rt.left - 1 && rb.right <= rt.right + 1
            && document.elementFromPoint(rb.left + rb.width / 2, rb.top + rb.height / 2) === badge : null,
          ou: rb ? Math.round(rb.left) + ',' + Math.round(rb.top) + '-' + Math.round(rb.right) + ',' + Math.round(rb.bottom) + ' cellule ' + Math.round(rt.left) + '-' + Math.round(rt.right)
            + ' dessus ' + ((document.elementFromPoint(rb.left + rb.width / 2, rb.top + rb.height / 2) || {}).className || 'rien') : null };
      });
    });
    const ecarts = P.map((x) => {
      const a = lignes.find((l) => l.id === x.id);
      if (!a) { return x.id + ' absent'; }
      /* 10/12 : le texte de l'ecran est normalise (espaces) ; le nom de la base aussi, sinon un nom a double espace
       * (« INJ  F/1 ») echouait alors que l'affichage etait juste */
      const nom = (x.description + (lettre(x.classe) ? ' (' + lettre(x.classe) + ')' : '')).replace(/\s+/g, ' ').trim();
      if (a.texte.indexOf(nom) !== 0) { return x.description + ' : texte « ' + a.texte + ' » ne commence pas par « ' + nom + ' »'; }
      if (String(x.reserve) !== String(Number(a.res))) { return x.description + ' : RES ' + a.res + ' / base ' + x.reserve; }
      if (x.reserve > 0) {
        if (a.badge !== 'Réserve' || a.quantite !== String(x.reserve)) { return x.description + ' : badge ' + JSON.stringify(a) + ' / réserve ' + x.reserve; }
        if (a.texte !== nom + ' Réserve') { return x.description + ' : badge pas juste après le nom : « ' + a.texte + ' »'; }
        if (lettre(x.classe) && a.apresClasse !== true) { return x.description + ' : badge avant la classe'; }
      } else if (a.badge !== null) { return x.description + ' : badge affiché sans réserve (' + x.reserve + ')'; }
      return null;
    }).filter(Boolean);
    ok('Rapprochement : badge « Réserve » <=> réserve en base > 0, quantité du badge = base = colonne RES, après le nom et la classe (6 lignes)',
      lignes.length === P.length && ecarts.length === 0, ecarts.join(' ; ') || JSON.stringify(lignes));
    ok('Cas variés : réserve 1, ≥ 20, avec classe, sans classe, ligne à 0, sans ligne', P[0].reserve === 1 && P[1].reserve >= 20 && P[2].classe && P[2].reserve > 0
      && !P[3].classe && P[3].reserve > 0 && P[4].reserve === 0 && P[5].reserve === 0, JSON.stringify(P.map((x) => [x.reserve, x.classe])));
    const avecBadge = lignes.filter((l) => l.badge);
    ok('Ergonomie : badge entier, sur la même ligne que le nom, non recouvert, à 1280×600 (noms longs compris)', avecBadge.length === 4 && avecBadge.every((l) => l.memeLigne === true), JSON.stringify(avecBadge.map((l) => l.memeLigne + ' ' + l.ou)));

    /* info-bulle au survol, comme l'utilisateur la voit */
    const cible = P[1];
    /* la ligne du produit, reperee par son rang dans la grille, puis son badge */
    const rang = await p.evaluate((id) => Ext.getCmp('gridpanelSuggestionID').getStore().findExact('lg_FAMILLE_ID', id), cible.id);
    const badge = p.locator('#gridpanelSuggestionID .badge-reserve[data-reserve="' + cible.reserve + '"]').first();
    await p.mouse.move(5, 5); await p.waitForTimeout(300);
    let bulle = '(badge absent)';
    const survolOk = rang >= 0 && await badge.hover({ timeout: 5000 }).then(() => true, (x) => { console.log('survol : ' + String(x.message).replace(/\s+/g, ' ').slice(0, 1500) + ' rang ' + rang); return false; });
    if (survolOk) {
      await p.waitForFunction(() => Array.from(document.querySelectorAll('.x-tip')).some((t) => t.offsetParent !== null && t.textContent.trim()), null, { timeout: 5000 }).catch(() => {});
      bulle = await p.evaluate(() => Array.from(document.querySelectorAll('.x-tip')).filter((t) => t.offsetParent !== null).map((t) => t.textContent.trim()).join(' | '));
    }
    ok('Ergonomie : au survol du badge, « En réserve : ' + cible.reserve + ' »', new RegExp('En réserve : ' + cible.reserve.toLocaleString('fr-FR').replace(/\s/g, '\\s?') + '\\b').test(bulle.replace(/ | /g, ' ')), bulle);
    ok('Aucune erreur JavaScript', erreurs.length === 0, erreurs.join(' | '));
  } catch (e) {
    ok('Parcours sans exception', false, e.stack || e.message);
  } finally {
    await b.close();
    const empreinte1 = empreinte();
    ok('Bilan : suggestion inchangée (produits, quantités), stocks réserve et rayon inchangés', empreinte0 === empreinte1, empreinte0 + ' / ' + empreinte1);
    nettoyer();
    ok('Jeu d\'essai retiré', sql(`SELECT COUNT(*) FROM t_suggestion_order WHERE lg_SUGGESTION_ORDER_ID = '${SUGG}'`) === '0'
      && sql(`SELECT COUNT(*) FROM t_suggestion_order_details WHERE lg_SUGGESTION_ORDER_DETAILS_ID LIKE '${MARQUE}%'`) === '0');
    const n = res.filter((r) => r.c).length;
    console.log('\n' + n + '/' + res.length + (n === res.length ? ' OK' : ' ECHEC'));
    process.exit(n === res.length ? 0 : 1);
  }
})();
