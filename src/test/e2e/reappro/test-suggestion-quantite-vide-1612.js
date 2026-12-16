/* SUGGESTION DE COMMANDE : QUANTITE VIDEE PUIS ENTREE (plaque, 15/12 13:11, HTTP 500 dans updateItemQteCmde).
 *
 * Constat : dans la saisie d'une suggestion, l'utilisateur efface la quantite d'une ligne et appuie sur Entree. L'ecran
 * envoie une quantite nulle, le serveur repond 500 (« quantite ne doit pas etre null ») et une fenetre « Erreur » s'ouvre.
 *
 * Jeu d'essai (retire a la fin, marque E2E-SQV-) : une suggestion de trois lignes, quantites 2, 5 et 3, prix d'achat
 * 100, 200 et 150, prix de vente 150, 250 et 220.
 * Parcours de l'utilisateur, 1280 x 600 : ouverture de la suggestion (« Nettoyer ? » : garder), la quantite de la
 * 1re ligne est en edition ;
 *   A. effacer la quantite, Entree : rien n'est envoye, aucune fenetre, le champ dit pourquoi, le curseur reste sur la
 *      ligne, la base et les montants affiches ne changent pas ;
 *   B. effacer encore, Entree une seconde fois : meme resultat (pas de second envoi) ;
 *   C. taper 4, Entree : la quantite est enregistree (4 x 100), la ligne suivante passe en edition ;
 *   D. 2e ligne : taper 7, Entree : enregistree (7 x 200), la 3e ligne passe en edition ;
 *   E. 3e ligne : effacer, Entree : refuse comme en A, la 3e ligne garde 3.
 * Rapprochement : quantite de la grille = int_NUMBER en base ; int_PRICE = quantite x prix d'achat ; montants d'achat
 * et de vente affiches = sommes en base.
 * Serveur (garde pour tout autre appelant) : quantite absente ou negative refusee par 400 avec un message, sans rien
 * ecrire ; ligne inconnue sans effet.
 * Bilan : seules les lignes 1 et 2 ont change, rien d'autre dans la suggestion.
 * Lancement seul : node src/test/e2e/reappro/test-suggestion-quantite-vide-1612.js
 */
const ENV_E2E = require('../outils/poste');
const vues = require('../outils/vues');
const { execFileSync } = require('child_process');
const { chromium } = require('playwright-core');
const res = [];
function ok(n, c, d) { res.push({ n, c: !!c }); console.log((c ? 'PASS' : 'FAIL') + '  ' + n + (d !== undefined ? '  [' + String(d).slice(0, 400) + ']' : '')); }
const BASE = ENV_E2E.BASE;
const URL = process.env.BASE || 'http://localhost:8080/prestige';
const q = (s) => execFileSync('mariadb', [...ENV_E2E.MARIADB, '--default-character-set=utf8mb4', BASE, '-sN'], { input: s, encoding: 'utf8' }).trim();
const M = 'E2E-SQV-';
const S = M + 'S';
const PAF = { L1: 100, L2: 200, L3: 150 };
const PV = { L1: 150, L2: 250, L3: 220 };

const G = q("SELECT g.lg_GROSSISTE_ID FROM t_grossiste g WHERE g.str_STATUT = 'enable' ORDER BY g.lg_GROSSISTE_ID LIMIT 1");
const [P1, P2, P3] = q("SELECT f.lg_FAMILLE_ID FROM t_famille f JOIN t_famille_stock s ON s.lg_FAMILLE_ID = f.lg_FAMILLE_ID AND s.lg_EMPLACEMENT_ID = '1' AND s.str_STATUT = 'enable'"
  + " WHERE f.str_STATUT = 'enable' AND f.int_CIP REGEXP '^[0-9]{7}$' AND IFNULL(f.bool_DECONDITIONNE, 0) = 0"
  + " AND (SELECT COUNT(*) FROM t_famille_stock x WHERE x.lg_FAMILLE_ID = f.lg_FAMILLE_ID AND x.lg_EMPLACEMENT_ID = '1') = 1"
  + " AND f.str_NAME REGEXP '^[A-Z]' ORDER BY f.str_NAME, f.lg_FAMILLE_ID LIMIT 3 OFFSET 70").split(/\r?\n/).filter(Boolean);

/* etat d'une ligne en base : quantite, montant, date de mise a jour */
const ligne = (l) => {
  const r = q(`SELECT CONCAT(int_NUMBER, '|', int_PRICE, '|', IFNULL(DATE_FORMAT(dt_UPDATED, '%Y-%m-%d %H:%i:%s.%f'), '')) FROM t_suggestion_order_details WHERE lg_SUGGESTION_ORDER_DETAILS_ID = '${M}${l}'`);
  const [n, pr, dt] = r.split('|');
  return { n: Number(n), prix: Number(pr), dt };
};
const empreinte = () => q(`SELECT IFNULL(GROUP_CONCAT(CONCAT(lg_SUGGESTION_ORDER_DETAILS_ID, ':', lg_FAMILLE_ID, ':', int_NUMBER, ':', int_PRICE, ':', int_PAF_DETAIL, ':', int_PRICE_DETAIL, ':', str_STATUT) ORDER BY lg_SUGGESTION_ORDER_DETAILS_ID SEPARATOR ';'), '') FROM t_suggestion_order_details WHERE lg_SUGGESTION_ORDER_ID = '${S}'`);
const sommes = () => q(`SELECT CONCAT(IFNULL(SUM(int_PRICE), 0), '|', IFNULL(SUM(int_PRICE_DETAIL * int_NUMBER), 0)) FROM t_suggestion_order_details WHERE lg_SUGGESTION_ORDER_ID = '${S}'`).split('|').map(Number);
function retirer() {
  q(`DELETE FROM t_suggestion_order_details WHERE lg_SUGGESTION_ORDER_ID = '${S}'; DELETE FROM t_suggestion_order WHERE lg_SUGGESTION_ORDER_ID = '${S}';`);
}

(async () => {
  retirer();
  ok('Précondition : un grossiste et trois produits', !!G && !!P1 && !!P2 && !!P3, JSON.stringify({ G, P1, P2, P3 }));
  q(`INSERT INTO t_suggestion_order (lg_SUGGESTION_ORDER_ID, str_REF, lg_GROSSISTE_ID, str_STATUT, dt_CREATED, dt_UPDATED) VALUES ('${S}', '${S}', '${G}', 'is_Process', NOW(), NOW());`
    + `INSERT INTO t_suggestion_order_details (lg_SUGGESTION_ORDER_DETAILS_ID, lg_SUGGESTION_ORDER_ID, lg_GROSSISTE_ID, lg_FAMILLE_ID, int_NUMBER, int_PRICE, int_PRICE_DETAIL, int_PAF_DETAIL, dt_CREATED, dt_UPDATED, str_STATUT, b_falg)`
    + ` VALUES ('${M}L1', '${S}', '${G}', '${P1}', 2, ${2 * PAF.L1}, ${PV.L1}, ${PAF.L1}, NOW(), NOW(), 'is_Process', 0),`
    + ` ('${M}L2', '${S}', '${G}', '${P2}', 5, ${5 * PAF.L2}, ${PV.L2}, ${PAF.L2}, NOW(), NOW(), 'is_Process', 0),`
    + ` ('${M}L3', '${S}', '${G}', '${P3}', 3, ${3 * PAF.L3}, ${PV.L3}, ${PAF.L3}, NOW(), NOW(), 'is_Process', 0);`);
  const avant = empreinte();
  const b = await ENV_E2E.lancer(chromium);
  const err = [];
  const envois = [];
  const suppressions = [];
  try {
    const ctx = await b.newContext({ viewport: { width: 1280, height: 600 } });
    const p = await ctx.newPage();
    await require('../support/question-nettoyage-suggestion').garder(p);
    p.on('pageerror', (e) => err.push(e.message));
    p.on('response', (r) => { if (/update-qte-cmde/.test(r.url())) { envois.push({ statut: r.status(), corps: r.request().postData() }); }
      if (r.request().method() === 'DELETE' && /suggestion\/item\//.test(r.url())) { suppressions.push(r.url()); } });
    await p.goto(URL + '/security/index.html', { waitUntil: 'domcontentloaded' });
    await vues.connexion(p, ENV_E2E.LOGIN, 'e2etest');
    await p.waitForFunction(() => window.Ext && window.testextjs && testextjs.app, null, { timeout: 90000 });
    await p.waitForTimeout(1500);
    await p.evaluate(() => { testextjs.app.getController('App').onRedirectTo('i_sugg_manager', {}); });
    await p.waitForFunction(() => Ext.ComponentQuery.query('i_sugg_manager').length > 0, null, { timeout: 30000 });
    await p.waitForTimeout(2000);
    await p.evaluate((r) => { const g = Ext.ComponentQuery.query('i_sugg_manager')[0]; if (g.down('#filtreStatut')) { g.down('#filtreStatut').setValue(''); }
      Ext.getCmp('rechecher').setValue(r); g.onRechClick(); }, S);
    await p.waitForFunction((r) => { const st = Ext.ComponentQuery.query('i_sugg_manager')[0].getStore(); return !st.isLoading() && st.findExact('str_REF', r) >= 0; }, S, { timeout: 30000 });
    await p.evaluate((r) => { const g = Ext.ComponentQuery.query('i_sugg_manager')[0]; g.onManageDetailsClick(g, g.getStore().findExact('str_REF', r)); }, S);
    await p.waitForFunction(() => { const g = Ext.getCmp('gridpanelSuggestionID'); return g && g.getStore().isLoading() === false && g.getStore().getCount() > 0; }, null, { timeout: 60000 });
    await p.locator('.sugg-fenetre-nettoyage').waitFor({ state: 'visible', timeout: 5000 }).catch(() => {});
    await require('../support/question-nettoyage-suggestion').repondre(p);
    await p.waitForTimeout(2500);

    /* etat de l'ecran : ligne en edition, valeur et message du champ, fenetres ouvertes, montants affiches, grille */
    const ecran = () => p.evaluate(() => {
      const g = Ext.getCmp('gridpanelSuggestionID'); const pl = g.getPlugin('cellplugin'); const ctx = pl.context || {};
      const ed = pl.activeEditor && pl.activeEditor.field; const a = document.activeElement;
      const fen = Ext.ComponentQuery.query('messagebox').filter((m) => m.isVisible()).map((m) => (m.title || '') + ' ' + (m.msg && m.msg.getEl ? m.msg.getEl().dom.textContent : ''));
      const grille = {}; g.getStore().each((r) => { grille[r.get('lg_SUGGESTION_ORDER_DETAILS_ID')] = Number(r.get('int_NUMBER')); });
      return { edition: !!pl.activeEditor, ligne: ctx.rowIdx, champ: ctx.field, valeur: ed ? ed.getRawValue() : null,
        erreurs: ed && ed.getErrors ? ed.getActiveErrors() : [], curseurDansGrille: !!a && g.el.dom.contains(a) && a.tagName === 'INPUT',
        fenetres: fen, achat: Ext.getCmp('int_ACHAT').getValue(), vente: Ext.getCmp('int_VENTE').getValue(), grille };
    });
    const montant = (t) => Number(String(t || '').replace(/[^0-9]/g, ''));
    const vider = async () => { await p.keyboard.press('Control+A'); await p.keyboard.press('Backspace'); await p.waitForTimeout(300); };
    const taper = async (v) => { await p.keyboard.press('Control+A'); await p.keyboard.type(String(v), { delay: 80 }); };
    const entree = async (attendreEnvoi) => {
      const att = attendreEnvoi ? p.waitForResponse((x) => /update-qte-cmde/.test(x.url()), { timeout: 15000 }).catch(() => null) : null;
      await p.keyboard.press('Enter');
      if (att) { await att; }
      await p.waitForTimeout(1800);
    };
    const refus = async (nom, l, ligneAttendue, base) => {
      const e = await ecran(); const apres = ligne(l);
      ok(`${nom} : aucune quantité envoyée au serveur`, envois.length === base.envois, JSON.stringify(envois));
      ok(`${nom} : aucune ligne supprimée`, suppressions.length === 0, JSON.stringify(suppressions));
      ok(`${nom} : aucune fenêtre ouverte`, e.fenetres.length === 0, JSON.stringify(e.fenetres));
      ok(`${nom} : le champ dit pourquoi (message dans le champ)`, e.erreurs.length > 0 && /quantit|entier/i.test(e.erreurs.join(' ')), JSON.stringify(e.erreurs));
      ok(`${nom} : la même ligne reste en édition, curseur dans le champ`, e.edition && e.ligne === ligneAttendue && e.champ === 'int_NUMBER' && e.curseurDansGrille, JSON.stringify(e));
      ok(`${nom} : base inchangée (quantité, montant, date)`, apres.n === base.ligne.n && apres.prix === base.ligne.prix && apres.dt === base.ligne.dt, JSON.stringify({ avant: base.ligne, apres }));
      ok(`${nom} : montants affichés inchangés`, e.achat === base.ecran.achat && e.vente === base.ecran.vente, JSON.stringify({ avant: [base.ecran.achat, base.ecran.vente], apres: [e.achat, e.vente] }));
    };
    const photo = async (l) => ({ envois: envois.length, ligne: ligne(l), ecran: await ecran() });

    const ordre = await p.evaluate(() => { const o = []; Ext.getCmp('gridpanelSuggestionID').getStore().each((r) => { o.push(r.get('lg_SUGGESTION_ORDER_DETAILS_ID')); }); return o.join(','); });
    ok('Précondition : la grille montre les lignes dans l\'ordre L1, L2, L3 (tri par nom)', ordre === [M + 'L1', M + 'L2', M + 'L3'].join(','), ordre);
    const e0 = await ecran();
    ok('Ouverture : la quantité de la 1re ligne est en édition', e0.edition && e0.ligne === 0 && e0.champ === 'int_NUMBER', JSON.stringify(e0));
    const [a0, v0] = sommes();
    ok('Ouverture : montants affichés = base (achat 1 650, vente 2 210)', montant(e0.achat) === a0 && montant(e0.vente) === v0 && a0 === 2 * 100 + 5 * 200 + 3 * 150 && v0 === 2 * 150 + 5 * 250 + 3 * 220, JSON.stringify({ e0: [e0.achat, e0.vente], base: [a0, v0] }));

    /* A et B : quantite effacee, Entree, deux fois */
    let base = await photo('L1');
    await vider(); await entree(false);
    await refus('A. Quantité effacée, Entrée', 'L1', 0, base);
    await vider(); await entree(false);
    await refus('B. Seconde Entrée sur le champ vide', 'L1', 0, base);

    /* C : quantite 4 sur la 1re ligne */
    await taper(4); await entree(true);
    let e = await ecran(); let l1 = ligne('L1');
    ok('C. 4 enregistré sur la 1re ligne (4 x 100 = 400)', l1.n === 4 && l1.prix === 400, JSON.stringify(l1));
    ok('C. Envoi unique, accepté', envois.length === 1 && envois[0].statut === 200 && JSON.parse(envois[0].corps).qte === 4, JSON.stringify(envois));
    ok('C. La 2e ligne passe en édition, la grille montre 4', e.edition && e.ligne === 1 && e.grille[M + 'L1'] === 4, JSON.stringify(e));

    /* D : quantite 7 sur la 2e ligne */
    await taper(7); await entree(true);
    e = await ecran(); const l2 = ligne('L2');
    ok('D. 7 enregistré sur la 2e ligne (7 x 200 = 1 400)', l2.n === 7 && l2.prix === 1400, JSON.stringify(l2));
    ok('D. La 3e ligne passe en édition, la grille montre 7', e.edition && e.ligne === 2 && e.grille[M + 'L2'] === 7, JSON.stringify(e));

    /* E : 3e ligne effacee, Entree */
    base = await photo('L3');
    await vider(); await entree(false);
    await refus('E. 3e ligne effacée, Entrée', 'L3', 2, base);

    /* F (retour de Codex, E3) : quantite decimale sur la 3e ligne. 0.001 etait arrondi a 0 : la ligne etait
       supprimee ; 1.5 partait au serveur. Attendu : refus comme une quantite vide. */
    base = await photo('L3');
    await taper('0,001'); await entree(false);
    await refus('F1. Quantité 0,001, Entrée', 'L3', 2, base);
    await taper('1,5'); await entree(false);
    await refus('F2. Quantité 1,5, Entrée', 'L3', 2, base);
    await p.keyboard.press('Escape'); await p.waitForTimeout(800);

    /* G (retour de Codex, E2) : quantite changee puis Tab (au lieu d'Entree) sur la 1re ligne. Attendu : la quantite
       affichee est celle de la base (enregistree, comme avec Entree). */
    await p.evaluate(() => Me_Window.saisirPremiereQuantite());
    await p.waitForTimeout(1000);
    const nEnvois = envois.length;
    await taper(8);
    const attTab = p.waitForResponse((x) => /update-qte-cmde/.test(x.url()), { timeout: 8000 }).catch(() => null);
    await p.keyboard.press('Tab');
    await attTab;
    await p.waitForTimeout(1800);
    e = await ecran(); l1 = ligne('L1');
    ok('G. Quantité 8 puis Tab : enregistrée (8 x 100 = 800), grille = base', l1.n === 8 && l1.prix === 800 && e.grille[M + 'L1'] === 8,
      JSON.stringify({ base: l1, grille: e.grille, envois: envois.slice(nEnvois) }));
    ok('G. Un seul envoi pour ce Tab', envois.length === nEnvois + 1, JSON.stringify(envois.slice(nEnvois)));

    /* H1 (seconde relecture de Codex) : refus sur la 1re ligne (quantite effacee, Entree), puis 9 et Tab sur la meme
       ligne. Le refus ne doit pas faire ignorer la saisie suivante. */
    await p.evaluate(() => Me_Window.saisirPremiereQuantite());
    await p.waitForTimeout(1000);
    await vider(); await entree(false);
    const nH1 = envois.length;
    await taper(9);
    const attH1 = p.waitForResponse((x) => /update-qte-cmde/.test(x.url()), { timeout: 8000 }).catch(() => null);
    await p.keyboard.press('Tab');
    await attH1;
    await p.waitForTimeout(1800);
    e = await ecran(); l1 = ligne('L1');
    ok('H1. Refus puis 9 et Tab sur la même ligne : 9 enregistré (900), grille = base, un seul envoi',
      l1.n === 9 && l1.prix === 900 && e.grille[M + 'L1'] === 9 && envois.length === nH1 + 1, JSON.stringify({ base: l1, grille: e.grille, envois: envois.slice(nH1) }));

    /* H3 (seconde relecture de Codex) : decimale arrondie a un entier par le champ (7,999 -> 8), puis Tab : refusee */
    for (const d of ['7,999', '1,001']) {
      await p.evaluate(() => Me_Window.saisirPremiereQuantite());
      await p.waitForTimeout(1000);
      const nH3 = envois.length; const avantH3 = ligne('L1');
      await taper(d);
      await p.keyboard.press('Tab');
      await p.waitForTimeout(2000);
      e = await ecran(); const apresH3 = ligne('L1');
      ok(`H3. « ${d} » puis Tab : rien envoyé ni supprimé, grille et base gardent 9`,
        envois.length === nH3 && suppressions.length === 0 && e.grille[M + 'L1'] === 9 && apresH3.n === 9 && apresH3.dt === avantH3.dt,
        JSON.stringify({ envois: envois.slice(nH3), grille: e.grille, base: apresH3 }));
      await p.keyboard.press('Escape'); await p.waitForTimeout(500);
    }

    /* H4 et H5 (troisieme relecture de Codex) : collage a la souris (le navigateur emet 'input', pas de touche) */
    const coller = (texte) => p.evaluate((t) => { const a = document.activeElement; a.value = t; a.dispatchEvent(new Event('input', { bubbles: true })); }, texte);
    for (const d of ['7,999', '1,001']) {
      await p.evaluate(() => Me_Window.saisirPremiereQuantite());
      await p.waitForTimeout(1000);
      const nH4 = envois.length; const avantH4 = ligne('L1');
      await coller(d);
      await p.keyboard.press('Tab');
      await p.waitForTimeout(2000);
      e = await ecran(); const apresH4 = ligne('L1');
      ok(`H4. « ${d} » collé à la souris puis Tab : rien envoyé, grille et base gardent 9`,
        envois.length === nH4 && suppressions.length === 0 && e.grille[M + 'L1'] === 9 && apresH4.n === 9 && apresH4.dt === avantH4.dt,
        JSON.stringify({ envois: envois.slice(nH4), grille: e.grille, base: apresH4 }));
      await p.keyboard.press('Escape'); await p.waitForTimeout(500);
    }
    /* H5 : champ efface au clavier, puis 12 colle a la souris, puis Tab : 12 enregistre */
    await p.evaluate(() => Me_Window.saisirPremiereQuantite());
    await p.waitForTimeout(1000);
    await vider();
    const nH5 = envois.length;
    await coller('12');
    const attH5 = p.waitForResponse((x) => /update-qte-cmde/.test(x.url()), { timeout: 8000 }).catch(() => null);
    await p.keyboard.press('Tab');
    await attH5;
    await p.waitForTimeout(1800);
    e = await ecran(); l1 = ligne('L1');
    ok('H5. Champ effacé puis 12 collé à la souris, Tab : 12 enregistré (1 200), grille = base, un seul envoi',
      l1.n === 12 && l1.prix === 1200 && e.grille[M + 'L1'] === 12 && envois.length === nH5 + 1, JSON.stringify({ base: l1, grille: e.grille, envois: envois.slice(nH5) }));

    /* rapprochement final : grille, base, montants */
    e = await ecran();
    const [a1, v1] = sommes();
    const l3 = ligne('L3');
    ok('Rapprochement : grille = base, ligne par ligne', e.grille[M + 'L1'] === ligne('L1').n && e.grille[M + 'L2'] === l2.n && e.grille[M + 'L3'] === l3.n, JSON.stringify({ grille: e.grille }));
    ok('Rapprochement : montant = quantité x prix d\'achat, ligne par ligne', ligne('L1').prix === 12 * PAF.L1 && l2.prix === 7 * PAF.L2 && l3.prix === 3 * PAF.L3, JSON.stringify([ligne('L1'), l2, l3]));
    ok('Rapprochement : montants affichés = sommes en base (achat 3 050, vente 4 210)', montant(e.achat) === a1 && montant(e.vente) === v1 && a1 === 1200 + 1400 + 450 && v1 === 12 * 150 + 7 * 250 + 3 * 220, JSON.stringify({ ecran: [e.achat, e.vente], base: [a1, v1] }));

    /* serveur : garde pour tout autre appelant (l'ecran n'envoie plus de quantite vide) */
    const appel = async (corps) => {
      const r = await p.request.post(URL + '/api/v1/suggestion/item/update-qte-cmde', { data: corps, headers: { 'Content-Type': 'application/json' } });
      return { statut: r.status(), texte: await r.text() };
    };
    const figee = empreinte();
    const r1 = await appel({ itemId: M + 'L3' });
    ok('Serveur : quantité absente refusée (400, message)', r1.statut === 400 && /quantit/i.test(r1.texte), JSON.stringify(r1));
    const r2 = await appel({ itemId: M + 'L3', qte: -2 });
    ok('Serveur : quantité négative refusée (400, message)', r2.statut === 400 && /quantit/i.test(r2.texte), JSON.stringify(r2));
    const r3 = await appel({ itemId: M + 'L3', qte: null });
    ok('Serveur : quantité null refusée (400)', r3.statut === 400, JSON.stringify(r3));
    ok('Serveur : rien écrit par les appels refusés', empreinte() === figee, empreinte());
    const r4 = await appel({ itemId: M + 'L3', qte: 0 });
    ok('Serveur : quantité 0 acceptée (comme avant), montant 0', r4.statut === 200 && ligne('L3').n === 0 && ligne('L3').prix === 0, JSON.stringify({ r4, l3: ligne('L3') }));

    /* bilan : seules les lignes touchees ont change */
    const attendu = avant.split(';').map((x) => {
      const c = x.split(':');
      if (c[0] === M + 'L1') { c[2] = '12'; c[3] = '1200'; }
      if (c[0] === M + 'L2') { c[2] = '7'; c[3] = '1400'; }
      if (c[0] === M + 'L3') { c[2] = '0'; c[3] = '0'; }
      return c.join(':');
    }).join(';');
    ok('Bilan : la suggestion n\'a que les changements attendus (3 lignes, aucune ajoutée ni retirée)', empreinte() === attendu, JSON.stringify({ attendu, obtenu: empreinte() }));
    ok('Aucune erreur JavaScript', err.length === 0, err.join(' | '));
  } catch (x) {
    ok('Exécution sans exception', false, x.stack || x.message);
  } finally {
    await b.close().catch(() => {});
    retirer();
    ok('Nettoyage : suggestion d\'essai retirée', q(`SELECT COUNT(*) FROM t_suggestion_order_details WHERE lg_SUGGESTION_ORDER_ID = '${S}'`) === '0' && q(`SELECT COUNT(*) FROM t_suggestion_order WHERE lg_SUGGESTION_ORDER_ID = '${S}'`) === '0');
    const ko = res.filter((r) => !r.c).length;
    console.log(`\n${res.length - ko}/${res.length} OK`);
    process.exit(ko ? 1 : 0);
  }
})();
