/* VENTE : PLUS D'ANCIEN NOM SURLIGNE PENDANT L'AJOUT D'UN PRODUIT (video de l'utilisateur du 21/12, « rechercheVente »).
 *
 * Constat : produit choisi dans la liste, Entree sur la quantite. Depuis le 03/12 (touches perdues en debut de ligne),
 * le curseur revient aussitot dans « Produit » avec l'ancien nom selectionne (surligne en bleu), et le champ ne se
 * vide qu'a la reponse de l'ajout : sur un serveur lent, le nom surligne reste visible et se voit nettement.
 * Attendu : pendant l'ajout, le champ « Produit » est vide (curseur dedans, rien de surligne), sans rien perdre de ce
 * que le 03/12 et le 12/12 ont apporte.
 *
 * Geste de la caissiere, ajout ralenti a RETARD ms dans le navigateur (le serveur repond ensuite pour de vrai), dans
 * les trois modes de VENTE_EFFET_CHARGEMENT (actuel, simple, mieux) :
 *  A. CIP tape, produit clique dans la liste, quantite 1, Entree : jamais l'ancien nom surligne pendant l'ajout ;
 *     champ vide et curseur dans « Produit » pendant l'ajout (hors « actuel » : boite modale, comme avant) ;
 *  B. quantite 2, Entree, puis le CIP suivant tape aussitot sans attendre : aucune touche perdue, le code reste dans
 *     le champ a la reponse ; Entree l'ajoute (quantite 1) ;
 *  C. quantite 3, Entree, puis une seconde Entree pendant l'ajout : une seule ligne, quantite 3 ;
 *  E. (retour de Codex) refus, avec une seconde Entree puis un clic hors du champ pendant l'ajout (lecture de la liste par
 *     ExtJS) : apres OK, le produit est toujours choisi et Entree dans la quantite l'ajoute (quantite 5) ;
 *  D. refus du serveur (vente terminee ailleurs), cinquieme produit : boite qui nomme le produit ; apres OK, le nom du produit est revenu
 *     dans « Produit », le produit est toujours choisi, et Entree dans la quantite l'ajoute (quantite 4).
 * Rapprochement : grille = base, ligne par ligne (produit, quantite). Bilan : exactement les lignes attendues, une par
 * produit, stocks inchanges (vente non terminee). Aucune erreur JavaScript.
 * Donnees : produits existants au stock pose a 50 puis remis, ventes notees puis retirees (nettoyage commun).
 *   BASE=http://localhost:14090/prestige E2E_DOMAINE=domain7 node vente/test-ajout-sans-surlignage-2112.js
 */
const C = require('../audits/commun');
const L = require('../ligne-comptant/commun');
const { ok, q } = C;
const vues = L.vues;

const MODES = (process.env.MODES || 'mieux,simple,actuel').split(',');
const RETARD = Number(process.env.RETARD || 1200);
const QTE = 'doventemanager #contenu [xtype=fieldcontainer] #qtyField';

/* CIP tape dans « Produit », puis clic sur la ligne du produit dans la liste (comme dans la video) */
async function choisirDansListe(p, cip) {
  await vues.cliquer(p, L.CHAMP_PRODUIT);
  await p.keyboard.press('Control+A');
  await p.keyboard.type(cip, { delay: 60 });
  await p.waitForFunction((a) => {
    const c = Ext.ComponentQuery.query(a.s)[0];
    return c.picker && c.picker.isVisible() && !c.getStore().isLoading() && c.picker.getStore().findExact('intCIP', a.cip) >= 0;
  }, { s: L.CHAMP_PRODUIT, cip }, { timeout: 20000 });
  const r = await p.evaluate((a) => {
    const c = Ext.ComponentQuery.query(a.s)[0], l = c.picker;
    const n = l.getNode(l.getStore().getAt(l.getStore().findExact('intCIP', a.cip)));
    const e = n.getBoundingClientRect();
    return { x: e.left + 40, y: e.top + e.height / 2 };
  }, { s: L.CHAMP_PRODUIT, cip });
  await p.mouse.click(r.x, r.y);
  await p.waitForFunction((s) => { const f = Ext.ComponentQuery.query(s)[0]; return f && document.activeElement === f.inputEl.dom; }, QTE, { timeout: 10000 });
}

/* journal du champ « Produit » toutes les 5 ms : texte, focus, selection, boite d'attente */
async function journal(p) {
  await p.evaluate((s) => {
    const c = Ext.ComponentQuery.query(s)[0], el = c.inputEl.dom, t0 = performance.now();
    window.__j = [];
    clearInterval(window.__h);
    window.__h = setInterval(() => {
      const mb = Ext.ComponentQuery.query('messagebox').some((x) => x.isVisible());
      window.__j.push({ t: Math.round(performance.now() - t0), texte: el.value, focus: document.activeElement === el,
        selection: document.activeElement === el && el.selectionEnd > el.selectionStart, boite: mb });
    }, 5);
  }, L.CHAMP_PRODUIT);
}
const finJournal = (p) => p.evaluate(() => { clearInterval(window.__h); return window.__j; });

const etat = (p) => p.evaluate((s) => {
  const c = Ext.ComponentQuery.query(s.produit)[0], f = Ext.ComponentQuery.query(s.qte)[0], g = Ext.ComponentQuery.query(s.grille)[0];
  return {
    texte: String(c.getRawValue() || ''), valeur: c.getValue(), focusProduit: document.activeElement === c.inputEl.dom,
    focusQte: document.activeElement === f.inputEl.dom, produitLibre: !c.readOnly && !c.hasCls('vp-attente'),
    qteLibre: !f.readOnly && !f.hasCls('vp-attente'),
    grille: g.getStore().getRange().map((r) => r.get('intCIP') + '/' + r.get('intQUANTITY')).sort()
  };
}, { produit: L.CHAMP_PRODUIT, qte: QTE, grille: L.GRILLE });

const boite = (p) => p.evaluate(() => {
  const m = Ext.ComponentQuery.query('messagebox').find((x) => x.isVisible() && !/^\s*En cours de traitement/.test(x.el.dom.textContent));
  return m ? m.el.dom.textContent : null;
});
async function cliquerOk(p) {
  const r = await p.evaluate(() => {
    const m = Ext.ComponentQuery.query('messagebox').find((x) => x.isVisible());
    const b = m && m.down('button[itemId=ok]');
    const e = b && b.el.dom.getBoundingClientRect();
    return e ? { x: e.left + e.width / 2, y: e.top + e.height / 2 } : null;
  });
  if (r) { await p.mouse.click(r.x, r.y); }
  await p.waitForFunction(() => !Ext.ComponentQuery.query('messagebox').some((x) => x.isVisible()), null, { timeout: 5000 }).catch(() => {});
  await p.waitForTimeout(300);
}

/* quantite tapee puis Entree ; attend la reponse de l'ajout (ralentie) */
async function validerQuantite(p, qte, pendant) {
  await p.keyboard.press('Control+A');
  await p.keyboard.type(String(qte), { delay: 40 });
  const rep = p.waitForResponse((r) => /\/vente\/add\/(vno|item)/.test(r.url()), { timeout: 60000 });
  await journal(p);
  await p.keyboard.press('Enter');
  if (pendant) { await pendant(); }
  await rep;
  await p.waitForTimeout(600);
  return finJournal(p);
}

const lignesBase = (id) => q(`SELECT CONCAT(f.int_CIP, '/', d.int_QUANTITY) FROM t_preenregistrement_detail d JOIN t_famille f ON f.lg_FAMILLE_ID = d.lg_FAMILLE_ID WHERE d.lg_PREENREGISTREMENT_ID = '${id}'`)
  .split(/\r?\n/).map((x) => x.trim()).filter(Boolean).sort();

(async () => {
  try {
    C.ouvrirCaisse();
    const P = [0, 1, 2, 3, 4, 5].map((i) => L.produitSimple(110 + i));
    const cips = P.map((x) => L.cip(x));
    const noms = P.map((x) => q(`SELECT str_NAME FROM t_famille WHERE lg_FAMILLE_ID = '${x.id}'`));
    ok('Précondition : six produits distincts à CIP unique', new Set(P.map((x) => x.id)).size === 6 && cips.every(Boolean), cips.join(','));
    const stocks0 = P.map((x) => C.stock(x));
    for (const mode of MODES) {
      C.parametre('VENTE_EFFET_CHARGEMENT', mode);
      const sess = await C.connecter();
      const p = sess.p;
      try {
        await p.waitForFunction(() => { const n = Ext.ComponentQuery.query('navigation')[0];
          return n && n.getStore().getRootNode().childNodes.length > 0 && !n.getStore().isLoading(); }, null, { timeout: 120000 });
        await L.nouvelleVente(p);
        await p.route(/\/vente\/add\/(vno|item)/, async (r) => { await new Promise((f) => setTimeout(f, RETARD)); return r.continue(); });

        /* A. produit clique dans la liste, quantite 1, Entree */
        await choisirDansListe(p, cips[0]);
        const jA = await validerQuantite(p, 1);
        const pendantA = jA.filter((x) => x.t > 30 && x.t < RETARD - 50);
        const surligneA = pendantA.filter((x) => x.selection && x.texte === noms[0]);
        ok(`[${mode}] A. pendant l'ajout, l'ancien nom n'est jamais affiché surligné dans « Produit »`, surligneA.length === 0,
          `${surligneA.length} relevés sur ${pendantA.length} avec « ${noms[0]} » surligné, premier à ${surligneA.length ? surligneA[0].t : '-'} ms`);
        if (mode !== 'actuel') {
          const vide = pendantA.filter((x) => x.focus && x.texte === '');
          ok(`[${mode}] A. pendant l'ajout, curseur dans « Produit », champ vide`, pendantA.length > 0 && vide.length === pendantA.length,
            JSON.stringify(pendantA.find((x) => !(x.focus && x.texte === '')) || null));
        } else {
          ok(`[${mode}] A. « actuel » : boîte d'attente pendant l'ajout, comme avant`, pendantA.some((x) => x.boite), `${pendantA.filter((x) => x.boite).length}/${pendantA.length}`);
        }
        const id = await L.venteCourante(p);
        L.noterVente(id);
        const eA = await etat(p);
        ok(`[${mode}] A. ligne ajoutée, « Produit » vide, curseur dans « Produit »`, !!id && eA.texte === '' && eA.focusProduit && eA.grille.includes(cips[0] + '/1'), JSON.stringify(eA));

        /* B. quantite 2, Entree, puis le CIP suivant tape aussitot (hors « actuel » : la boite modale prend les touches, comme avant) */
        await choisirDansListe(p, cips[1]);
        await validerQuantite(p, 2, mode === 'actuel' ? null : async () => { await p.waitForTimeout(120); await p.keyboard.type(cips[2], { delay: 40 }); });
        const eB = await etat(p);
        if (mode !== 'actuel') {
          ok(`[${mode}] B. CIP tapé pendant l'ajout : aucune touche perdue, il reste dans « Produit »`, eB.texte === cips[2] && eB.focusProduit, JSON.stringify(eB));
          /* Entree sur le CIP : la liste le choisit et passe a la quantite (1), puis Entree l'ajoute, comme a la caisse */
          const rB = p.waitForResponse((r) => /\/vente\/add\/(vno|item)/.test(r.url()), { timeout: 60000 });
          await p.keyboard.press('Enter');
          const versQte = await p.waitForFunction((s) => { const f = Ext.ComponentQuery.query(s)[0]; return f && document.activeElement === f.inputEl.dom; }, QTE, { timeout: 8000 }).then(() => true, () => false);
          if (versQte) { await p.keyboard.press('Enter'); }
          await rB;
          await p.waitForTimeout(800);
          const eB2 = await etat(p);
          ok(`[${mode}] B. Entrée sur ce CIP : produit ajouté une fois`, eB2.grille.filter((x) => x.startsWith(cips[2] + '/')).length === 1, JSON.stringify(eB2));
        }

        /* C. quantite 3, Entree, seconde Entree pendant l'ajout */
        await choisirDansListe(p, cips[3]);
        await validerQuantite(p, 3, async () => { await p.waitForTimeout(150); await p.keyboard.press('Enter'); });
        await p.waitForTimeout(800);
        const eC = await etat(p);
        ok(`[${mode}] C. seconde Entrée pendant l'ajout : une seule ligne, quantité 3`, lignesBase(id).filter((x) => x.startsWith(cips[3] + '/')).join() === cips[3] + '/3'
          && !eC.focusQte && !(await boite(p)), JSON.stringify({ eC, base: lignesBase(id) }));

        /* D. refus du serveur : vente terminee ailleurs entre-temps */
        await p.unroute(/\/vente\/add\/(vno|item)/);
        await p.route(/\/vente\/add\/(vno|item)/, async (r) => { await new Promise((f) => setTimeout(f, RETARD)); return r.continue(); });
        const statut = q(`SELECT str_STATUT FROM t_preenregistrement WHERE lg_PREENREGISTREMENT_ID = '${id}'`).trim();
        const base0 = lignesBase(id);
        await choisirDansListe(p, cips[4]);
        const nomD = noms[4], cipD = cips[4];
        let texteBoite = null;
        C.exec(`UPDATE t_preenregistrement SET str_STATUT = 'is_Closed' WHERE lg_PREENREGISTREMENT_ID = '${id}'`);
        try {
          await p.keyboard.press('Control+A');
          await p.keyboard.type('4', { delay: 40 });
          await p.keyboard.press('Enter');
          await p.waitForFunction(() => Ext.ComponentQuery.query('messagebox').some((x) => x.isVisible() && /Produit non ajout/.test(x.el.dom.textContent)), null, { timeout: 20000 });
          texteBoite = await boite(p);
        } finally {
          C.exec(`UPDATE t_preenregistrement SET str_STATUT = '${statut}' WHERE lg_PREENREGISTREMENT_ID = '${id}'`);
        }
        ok(`[${mode}] D. refus : boîte « Produit non ajouté » qui nomme le produit`, !!texteBoite && texteBoite.includes(nomD), String(texteBoite).slice(0, 200));
        await cliquerOk(p);
        const eD = await etat(p);
        const idD = P[4].id;
        ok(`[${mode}] D. après OK : le nom est revenu dans « Produit », le produit est toujours choisi, saisie libérée, curseur dans la quantité`,
          eD.texte === nomD && eD.valeur === idD && eD.produitLibre && eD.qteLibre && eD.focusQte, JSON.stringify(eD));
        const rD = p.waitForResponse((r) => /\/vente\/add\/(vno|item)/.test(r.url()), { timeout: 60000 });
        await p.keyboard.press('Enter');
        await rD;
        await p.waitForTimeout(800);
        const baseD = lignesBase(id);
        ok(`[${mode}] D. Entrée dans la quantité : le produit refusé est ajouté (quantité 4)`, baseD.includes(cipD + '/4') && baseD.length === base0.length + 1, JSON.stringify({ base0, baseD }));

        /* E. refus avec seconde Entree et clic hors du champ pendant l'ajout */
        const baseE0 = lignesBase(id);
        await choisirDansListe(p, cips[5]);
        let boiteE = null;
        C.exec(`UPDATE t_preenregistrement SET str_STATUT = 'is_Closed' WHERE lg_PREENREGISTREMENT_ID = '${id}'`);
        try {
          await p.keyboard.press('Control+A');
          await p.keyboard.type('5', { delay: 40 });
          await p.keyboard.press('Enter');
          await p.waitForTimeout(150);
          await p.keyboard.press('Enter');
          await p.waitForTimeout(150);
          const hors = await p.evaluate((g) => { const e = Ext.ComponentQuery.query(g)[0].el.dom.getBoundingClientRect(); return { x: e.left + e.width / 2, y: e.bottom - 20 }; }, L.GRILLE);
          await p.mouse.click(hors.x, hors.y);
          await p.waitForFunction(() => Ext.ComponentQuery.query('messagebox').some((x) => x.isVisible() && /Produit non ajout/.test(x.el.dom.textContent)), null, { timeout: 20000 });
          boiteE = await boite(p);
        } finally {
          C.exec(`UPDATE t_preenregistrement SET str_STATUT = '${statut}' WHERE lg_PREENREGISTREMENT_ID = '${id}'`);
        }
        ok(`[${mode}] E. refus (seconde Entrée et clic hors du champ pendant l'ajout) : boîte qui nomme le produit`, !!boiteE && boiteE.includes(noms[5]), String(boiteE).slice(0, 160));
        await cliquerOk(p);
        const eE = await etat(p);
        ok(`[${mode}] E. après OK : le nom est revenu et le produit est toujours choisi`, eE.texte === noms[5] && eE.valeur === P[5].id && eE.produitLibre && eE.qteLibre, JSON.stringify(eE));
        await vues.cliquer(p, QTE);
        const rE = p.waitForResponse((r) => /\/vente\/add\/(vno|item)/.test(r.url()), { timeout: 60000 });
        await p.keyboard.press('Enter');
        await rE;
        await p.waitForTimeout(800);
        const baseE = lignesBase(id);
        ok(`[${mode}] E. Entrée dans la quantité : le produit est ajouté (quantité 5), une seule fois`, baseE.includes(cips[5] + '/5') && baseE.length === baseE0.length + 1, JSON.stringify({ baseE0, baseE }));

        /* rapprochement et bilan */
        const eF = await etat(p);
        const attendu = [cips[0] + '/1', cips[1] + '/2', cips[3] + '/3', cips[4] + '/4', cips[5] + '/5'].concat(mode === 'actuel' ? [] : [cips[2] + '/1']).sort();
        const baseF = lignesBase(id);
        ok(`[${mode}] rapprochement : grille = base, ligne par ligne (produit/quantité)`, JSON.stringify(eF.grille) === JSON.stringify(baseF), JSON.stringify({ grille: eF.grille, base: baseF }));
        ok(`[${mode}] bilan : exactement les lignes attendues, une par produit`, JSON.stringify(baseF) === JSON.stringify(attendu), JSON.stringify({ attendu, baseF }));
        ok(`[${mode}] bilan : stocks inchangés (vente non terminée)`, P.every((x, i) => C.stock(x) === stocks0[i]), JSON.stringify(P.map((x) => C.stock(x))));
        ok(`[${mode}] aucune erreur JavaScript`, sess.erreurs.length === 0, sess.erreurs.join(' | '));
      } finally {
        await sess.b.close().catch(() => {});
      }
    }
  } catch (e) {
    ok('Parcours sans exception', false, e.stack || String(e));
  } finally {
    C.nettoyer();
    process.exit(C.bilan() ? 1 : 0);
  }
})();
