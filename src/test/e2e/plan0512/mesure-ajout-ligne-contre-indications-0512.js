/* MESURE : delai d'ajout d'une ligne a l'ecran de vente, avant / apres les contre-indications et l'activation des
 * interactions entre produits (demande du 05/12/2026).
 *
 * Un client d'essai (ZZAUDIT) avec 4 terrains est associe a une vente au comptant, puis 12 articles sont ajoutes au
 * clavier (CIP, quantite, Entree). Pour chaque ligne : temps jusqu'a la reponse de l'ajout (la grille est rechargee
 * avec elle en mode « mieux »), et temps jusqu'a la fin de TOUS les appels qui suivent (bandeau des interactions et,
 * s'il existe, bandeau des contre-indications). Mediane et maximum. Rien n'est cloture ; tout est retire a la fin.
 *   ETIQUETTE=avant|apres BASE=http://localhost:15090/prestige node src/test/e2e/plan0512/mesure-ajout-ligne-contre-indications-0512.js
 */
const A = require('../audits/commun');
const L = require('../ligne-comptant/commun');
const { ok, q, exec } = A;
const vues = L.vues;
const N = 12;

const med = (l) => { const s = [...l].sort((a, b) => a - b); return s[Math.floor(s.length / 2)]; };

(async () => {
  let sess = null;
  try {
    A.ouvrirCaisse();
    A.parametre('VENTE_EFFET_CHARGEMENT', 'mieux');
    if (process.env.INTERACTIONS) { A.parametre('KEY_INTERACTIONS_VENTE', process.env.INTERACTIONS); }
    const produits = [];
    for (let i = 0; i < N; i++) { produits.push(L.produitSimple(60 + i)); }
    sess = await L.connecterEtOuvrirVente();
    const p = sess.p;
    const s = Date.now().toString().slice(-6);
    const cree = await p.evaluate(async (a) => JSON.parse(await (await fetch('../api/v1/client/add/lambda', { method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ strFIRSTNAME: 'ZZME' + a, strLASTNAME: 'ZZAUDITMESURE', strADRESSE: '0701' + a, lgTYPECLIENTID: '6' }) })).text()), s);
    const clientId = cree.data && cree.data.lgCLIENTID;
    for (const t of ['TERRAIN_ULCERE', 'TERRAIN_HTA', 'TERRAIN_ALLERGIE_PENICILLINE', 'TERRAIN_DIABETE']) {
      exec(`INSERT IGNORE INTO t_client_terrain (lg_CLIENT_ID, lg_TERRAIN_ID, dt_CREATED) SELECT '${clientId}', '${t}', NOW() FROM t_terrain_clinique WHERE lg_TERRAIN_ID = '${t}'`);
    }
    let enVol = 0;
    p.on('request', (r) => { if (/\/(monographie\/interactions|contre-indications)\/vente\//.test(r.url())) { enVol++; } });
    const fin = (r) => { if (/\/(monographie\/interactions|contre-indications)\/vente\//.test(r.request().url())) { enVol--; } };
    p.on('requestfinished', fin); p.on('requestfailed', fin);
    const ajout = [], total = [];
    for (let i = 0; i < N; i++) {
      const pr = produits[i];
      await vues.cliquer(p, L.CHAMP_PRODUIT);
      await p.keyboard.press('Control+A');
      await p.keyboard.type(L.cip(pr), { delay: 20 });
      await p.locator('.x-boundlist-item:visible').filter({ hasText: L.cip(pr) }).first().click();
      await p.waitForFunction(() => { const f = Ext.ComponentQuery.query('doventemanager #contenu [xtype=fieldcontainer] #qtyField')[0]; return f && document.activeElement === f.inputEl.dom; }, null, { timeout: 15000 }).catch(() => {});
      await p.keyboard.press('Control+A');
      await p.keyboard.type('1');
      const t0 = Date.now();
      const rep = p.waitForResponse((r) => /\/vente\/add\/(vno|item)/.test(r.url()), { timeout: 60000 });
      await p.keyboard.press('Enter');
      await rep;
      await p.waitForFunction((n) => Ext.ComponentQuery.query('doventemanager #contenu #gridContainer #venteGrid')[0].getStore().getTotalCount() >= n, i + 1, { timeout: 30000 });
      ajout.push(Date.now() - t0);
      await p.waitForTimeout(30);
      const limite = Date.now() + 30000;
      while (enVol > 0 && Date.now() < limite) { await p.waitForTimeout(10); }
      total.push(Date.now() - t0);
      if (i === 0) {
        L.noterVente(await L.venteCourante(p));
        const maj = p.waitForResponse((r) => /\/vente\/update\/client/.test(r.url()), { timeout: 30000 });
        await vues.cliquer(p, 'doventemanager #contenu #btnClientComptant');
        await p.waitForFunction(() => Ext.ComponentQuery.query('clientLambda').some((w) => w.isVisible()), null, { timeout: 15000 });
        await p.waitForTimeout(600);
        await p.keyboard.type('ZZME' + s, { delay: 30 });
        const ligne = p.locator('.x-window .x-grid-row').filter({ visible: true, hasText: 'ZZME' + s }).first();
        await ligne.waitFor({ timeout: 20000 });
        await ligne.locator('img.x-action-col-icon').first().click();
        await maj;
        await p.waitForTimeout(1500);
      }
      for (let k = 0; k < 3 && await vues.texteMessage(p); k++) { await vues.repondre(p, 'ok').catch(() => {}); await p.waitForTimeout(300); }
    }
    const e = process.env.ETIQUETTE || 'mesure';
    const a = ajout.slice(1), tt = total.slice(1); // la premiere ligne cree la vente
    console.log(`MESURE ${e}  ajout (reponse + grille) : mediane ${med(a)} ms, max ${Math.max(...a)} ms ; jusqu'a la fin des bandeaux : mediane ${med(tt)} ms, max ${Math.max(...tt)} ms`);
    console.log(`MESURE ${e}  detail ajout ${a.join(',')} ; total ${tt.join(',')}`);
    ok('Mesure faite sur ' + a.length + ' lignes', a.length === N - 1);
  } catch (err) {
    ok('Déroulé sans exception', false, err.stack);
  } finally {
    if (sess) { await sess.b.close().catch(() => {}); }
    A.nettoyer();
    process.exit(A.bilan() ? 1 : 0);
  }
})();
