/* PREMIERE TOUCHE EN DEBUT DE VENTE, SOUS CHARGE (13/12).
 *
 * Constat (endurance, 13/12, pendant l'essai de pic d'une autre session qui chargeait le poste) : au debut de la vente 15,
 * le CIP « 4637378 » tape au clavier est arrive « 637378 » dans « Produit » ; le curseur etait pourtant dans le champ.
 * Jamais vu sur 500 ventes sans charge. Question : la premiere touche d'une nouvelle vente peut-elle etre perdue ?
 *
 * Parcours de la caissiere, au clavier, dans le meme onglet : vente de 1 ou 2 lignes, net (Entree sur « Produit » vide),
 * montant recu, Entree, « Imprimer le ticket ? » Non, puis le CIP de la vente suivante tape des que le curseur est dans
 * « Produit » (comme une caissiere qui enchaine). Une vente sur SUPPR retire une ligne avant d'encaisser (la vente 14 du
 * constat en avait retire une).
 *
 * Controle a chaque debut de vente : le texte de « Produit » est exactement le CIP tape. En cas d'ecart, le journal de la
 * page (focus, touches, appels qui changent le texte du champ ou le curseur, avec leur origine) est garde et affiche.
 *
 * Charge : RALENTI=n (processeur du navigateur ralenti n fois, Chromium) ; CHARGE=n (n fils de calcul qui occupent le
 * processeur du poste pendant tout le test, comme d'autres postes ou navigateurs ouverts).
 *
 * Lancement seul :
 *   BASE=http://localhost:15090/prestige E2E_DOMAINE=domain8 [VENTES=60] [RALENTI=4] [CHARGE=6] node gels-vente/test-touche-debut-vente-1312.js
 */
const { Worker } = require('worker_threads');
const G = require('./commun-gels');
G.verrouiller('premiere touche en debut de vente', false);
const { A, L } = G;
const { ok, q } = A;

const VENTES = Number(process.env.VENTES || 60);
const SUPPR = Number(process.env.SUPPR || 7);
const NB_PRODUITS = Number(process.env.NB_PRODUITS || 8);
const RYTHME = Number(process.env.RYTHME || 60);
const RALENTI = Number(process.env.RALENTI || 1);
const CHARGE = Number(process.env.CHARGE || 0);

/* journal de la page : focus, touches, et appels qui changent le texte ou le curseur de « Produit » */
const POSER_JOURNAL = (champ) => {
  if (window.__tdv) { return; }
  const j = window.__tdv = { ev: [] };
  const t = () => Math.round(performance.now());
  const id = (el) => (el && (el.id || el.tagName)) || '';
  const pile = () => String(new Error().stack || '').split('\n').slice(3, 7).map((s) => s.trim().replace(/^at /, '').replace(/https?:\/\/[^/]+/, '')).join(' < ');
  const garder = (x) => { j.ev.push(x); if (j.ev.length > 300) { j.ev.splice(0, 100); } };
  document.addEventListener('focusin', (e) => garder({ t: t(), quoi: 'focusin', el: id(e.target) }), true);
  document.addEventListener('focusout', (e) => garder({ t: t(), quoi: 'focusout', el: id(e.target) }), true);
  document.addEventListener('keydown', (e) => garder({ t: t(), quoi: 'touche', k: e.key.length === 1 ? 'car' : e.key, el: id(e.target), annulee: e.defaultPrevented }), true);
  document.addEventListener('keydown', (e) => { if (e.defaultPrevented) { garder({ t: t(), quoi: 'touche annulee (apres)', k: e.key.length === 1 ? 'car' : e.key, el: id(e.target) }); } }, false);
  document.addEventListener('input', (e) => garder({ t: t(), quoi: 'input', el: id(e.target), long: (e.target.value || '').length }), true);
  const c = Ext.ComponentQuery.query(champ)[0];
  ['setRawValue', 'setValue', 'clearValue', 'reset', 'focus', 'selectText', 'collapse'].forEach((m) => {
    const o = c[m];
    c[m] = function () {
      const a0 = arguments[0];
      garder({ t: t(), quoi: 'produit.' + m, arg: typeof a0 === 'string' ? 'texte(' + a0.length + ')' : a0 === null || a0 === undefined ? String(a0) : typeof a0,
        long: (c.getRawValue() || '').length, pile: pile() });
      return o.apply(this, arguments);
    };
  });
  j.marquer = (m) => garder({ t: t(), quoi: '--- ' + m });
};

function demarrerCharge(n) {
  const fils = [];
  for (let i = 0; i < n; i++) {
    fils.push(new Worker('const f = Date.now; for (;;) { const d = f(); while (f() - d < 50) { Math.sqrt(Math.random()); } }', { eval: true }));
  }
  return () => fils.forEach((w) => w.terminate());
}

const curseurProduit = (p, ms) => p.waitForFunction((c) => { const x = Ext.ComponentQuery.query(c)[0];
  return x && x.inputEl && document.activeElement === x.inputEl.dom; }, L.CHAMP_PRODUIT, { timeout: ms || 15000, polling: 30 });
const brut = (p) => p.evaluate((c) => { const x = Ext.ComponentQuery.query(c)[0]; return x ? x.getRawValue() : null; }, L.CHAMP_PRODUIT);
const nbLignes = (p) => p.evaluate((g) => { const x = Ext.ComponentQuery.query(g)[0]; return x ? x.getStore().getCount() : -1; }, L.GRILLE);

(async () => {
  let sess = null, arreterCharge = () => {};
  try {
    ok('Precondition : caisse ouverte pour le compte d\'essai (le test n\'en ouvre pas)',
      q("SELECT COUNT(*) FROM t_resume_caisse r JOIN t_user u ON u.lg_USER_ID = r.lg_USER_ID WHERE u.str_LOGIN = '"
        + G.ENV_E2E.LOGIN + "' AND r.str_STATUT = 'is_Using'") !== '0');
    const produits = Array.from({ length: NB_PRODUITS }, (_, i) => A.produit(160 + i, 500, " AND f.int_PRICE BETWEEN 1000 AND 6000 AND f.int_CIP REGEXP '^[0-9]{7}$'"
      + ' AND NOT EXISTS (SELECT 1 FROM t_promotion_product pp WHERE pp.lg_FAMILLE_ID = f.lg_FAMILLE_ID)'
      + ' AND (SELECT COUNT(*) FROM t_famille x WHERE x.int_CIP = f.int_CIP) = 1'
      + " AND COALESCE(f.is_scheduled, 0) = 0")).map((x) => ({ x, cip: L.cip(x) }));
    ok('Precondition : ' + NB_PRODUITS + ' produits distincts a CIP unique', new Set(produits.map((y) => y.cip)).size === NB_PRODUITS
      && produits.every((y) => /^\d{7}$/.test(y.cip)), produits.map((y) => y.cip).join(' '));

    sess = await G.connecter({ width: 1500, height: 900 }, 'chromium');
    const { p, erreurs } = sess;
    if (RALENTI > 1) { const cdp = await p.context().newCDPSession(p); await cdp.send('Emulation.setCPUThrottlingRate', { rate: RALENTI }); }
    await L.nouvelleVente(p);
    await p.evaluate(POSER_JOURNAL, L.CHAMP_PRODUIT);
    arreterCharge = demarrerCharge(CHARGE);
    console.log('   charge : processeur du navigateur ralenti ' + RALENTI + ' fois, ' + CHARGE + ' fil(s) de calcul sur le poste');

    const pertes = [], ventesOk = [];
    /* tape un CIP au debut d'une ligne ; rend le texte vu juste apres la derniere touche */
    const taper = async (cip) => { await p.keyboard.type(cip, { delay: RYTHME }); await p.waitForTimeout(80); return brut(p); };
    const ligne = async (v, i, cip, debutVente) => {
      let vu = await taper(cip);
      if (vu !== cip) {
        const j = await p.evaluate(() => window.__tdv.ev.slice(-45));
        pertes.push({ vente: v, ligne: i + 1, debutVente, tape: cip, vu, journal: j });
        console.log('   PERTE vente ' + v + ' ligne ' + (i + 1) + (debutVente ? ' (debut de vente)' : '') + ' : tape ' + cip + ', vu « ' + vu + ' »');
        await p.keyboard.press('Control+A'); await p.keyboard.press('Backspace');
        vu = await taper(cip);
        if (vu !== cip) { throw new Error('vente ' + v + ' : CIP jamais saisi en entier (« ' + vu + ' »)'); }
      }
      await p.waitForFunction((c) => { const x = Ext.ComponentQuery.query(c)[0]; return x && x.isExpanded && x.getStore().getCount() === 1 && !x.getStore().isLoading(); },
        L.CHAMP_PRODUIT, { timeout: 20000, polling: 30 });
      await p.waitForTimeout(120);
      await p.keyboard.press('Enter');
      await p.waitForFunction(() => { const a = document.activeElement; const c = Ext.ComponentQuery.query('doventemanager #contenu [xtype=fieldcontainer] #qtyField')[0];
        return c && c.inputEl && a === c.inputEl.dom; }, null, { timeout: 15000, polling: 20 });
      await p.waitForTimeout(150);
      await p.keyboard.press('Control+A');
      await p.keyboard.type('1', { delay: RYTHME });
      await p.waitForTimeout(150);
      await p.keyboard.press('Enter');
    };

    for (let v = 1; v <= VENTES; v++) {
      const nL = 1 + (v % 2);
      await curseurProduit(p, 20000);
      await p.evaluate((x) => window.__tdv.marquer('vente ' + x), v);
      for (let i = 0; i < nL; i++) {
        if (i > 0) { await curseurProduit(p, 20000); }
        await ligne(v, i, produits[(v * 3 + i) % NB_PRODUITS].cip, i === 0);
        await p.waitForTimeout(250);
      }
      await p.waitForFunction(([g, n]) => { const x = Ext.ComponentQuery.query(g)[0]; const c = testextjs.app.getController('VenteCtr');
        return x && x.getStore().getCount() === n && !c.ajoutEnCours && !c.creationVenteEnCours; }, [L.GRILLE, nL], { timeout: 30000, polling: 50 });
      L.noterVente(await L.venteCourante(p));
      if (SUPPR > 0 && v % SUPPR === 0 && nL > 1) {
        const rep = p.waitForResponse((x) => /remove\/vno\/item\//.test(x.url()), { timeout: 20000 }).catch(() => null);
        const idSuppr = await p.evaluate((g) => { const x = Ext.ComponentQuery.query(g)[0]; const st = x.getStore(); const r = st.getAt(st.getCount() - 1);
          const col = x.columns.filter((k) => k.xtype === 'actioncolumn')[0];
          if (!r || !col) { return null; } const cell = x.getView().getCell(r, col); const el = cell.down('img', true) || cell.dom;
          el.id = el.id || ('e2e-suppr-' + Math.random().toString(36).slice(2)); return el.id; }, L.GRILLE);
        if (idSuppr) { await p.click('#' + idSuppr, { timeout: 5000 }); }
        await rep;
        await p.waitForTimeout(600);
        await p.click(await G.selecteur(p, L.CHAMP_PRODUIT));
      }
      /* net : Entree sur « Produit » vide, curseur dans le montant recu (une seconde Entree si la premiere est sans effet) */
      await curseurProduit(p, 15000).catch(async () => { await p.click(await G.selecteur(p, L.CHAMP_PRODUIT)); });
      await p.keyboard.press('Control+A'); await p.keyboard.press('Backspace');
      const dansMontant = () => p.waitForFunction(() => { const c = testextjs.app.getController('VenteCtr').getMontantRecu();
        return c && c.inputEl && document.activeElement === c.inputEl.dom; }, null, { timeout: 10000, polling: 30 }).then(() => true, () => false);
      await p.keyboard.press('Enter');
      if (!await dansMontant()) {
        await p.click(await G.selecteur(p, L.CHAMP_PRODUIT));
        await p.keyboard.press('Control+A'); await p.keyboard.press('Backspace');
        await p.keyboard.press('Enter');
        if (!await dansMontant()) { throw new Error('vente ' + v + ' : curseur jamais dans le montant recu'); }
      }
      await p.waitForTimeout(300);
      const net = await p.evaluate(() => { const c = testextjs.app.getController('VenteCtr'); const d = c.getNetAmountToPay ? c.getNetAmountToPay() : null;
        return d ? Number(d.net !== undefined ? d.net : d.montantNet) : 0; });
      await p.keyboard.press('Control+A');
      await p.keyboard.type(String(net > 0 ? net : 0), { delay: RYTHME });
      await p.waitForTimeout(250);
      const clot = p.waitForResponse((x) => /\/vente\/cloturer\/vno/.test(x.url()), { timeout: 60000 });
      await p.keyboard.press('Enter');
      const rc = await clot;
      try { const idv = JSON.parse(rc.request().postData() || '{}').venteId; if (idv) { ventesOk.push(String(idv)); } } catch (x) { /* */ }
      for (let k = 0; k < 40; k++) {
        const m = await G.vues.texteMessage(p).catch(() => '');
        if (m && /imprimer le ticket/i.test(m)) { await G.vues.repondre(p, 'no'); break; }
        if (m) { throw new Error('vente ' + v + ' : message inattendu « ' + m.slice(0, 120) + ' »'); }
        await p.waitForTimeout(100);
      }
      await p.waitForFunction((g) => { const x = Ext.ComponentQuery.query(g)[0]; return x && x.getStore().getCount() === 0; }, L.GRILLE, { timeout: 15000 });
    }
    arreterCharge();

    const debut = pertes.filter((x) => x.debutVente);
    ok('Aucune touche perdue au debut d\'une vente (' + VENTES + ' ventes)', debut.length === 0,
      debut.map((x) => 'vente ' + x.vente + ' : ' + x.tape + ' -> ' + x.vu).join(' ; '));
    ok('Aucune touche perdue au debut d\'une ligne suivante', pertes.length === debut.length,
      pertes.filter((x) => !x.debutVente).map((x) => 'vente ' + x.vente + ' ligne ' + x.ligne + ' : ' + x.tape + ' -> ' + x.vu).join(' ; '));
    pertes.slice(0, 3).forEach((x) => {
      console.log('   journal de la vente ' + x.vente + ' (ligne ' + x.ligne + ') :');
      x.journal.forEach((e) => console.log('     ' + JSON.stringify(e)));
    });
    const closes = ventesOk.length ? Number(q("SELECT COUNT(*) FROM t_preenregistrement WHERE str_STATUT = 'is_Closed' AND lg_PREENREGISTREMENT_ID IN ('"
      + ventesOk.map((x) => x.replace(/'/g, '')).join("','") + "')")) : 0;
    ok('Ventes encaissees a l\'ecran = ventes closes en base, une a une', ventesOk.length === VENTES && closes === VENTES, 'ecran ' + ventesOk.length + ', base ' + closes);
    ok('Aucune erreur JavaScript', erreurs.length === 0, erreurs.slice(0, 3).join(' | '));
  } catch (e) {
    ok('Deroulement sans exception', false, String(e && e.stack || e).slice(0, 600));
  } finally {
    arreterCharge();
    if (sess) { await sess.b.close().catch(() => {}); }
    await A.nettoyer();
    G.leverVerrous();
    A.bilan();
  }
})();
