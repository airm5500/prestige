/* AJOUT DE PRODUIT REFUSE, DANS LES TROIS MODES DE VENTE_EFFET_CHARGEMENT (question du 02/12, message clarifie le 03/12).
 *
 * Geste de la caissiere : un premier produit ajoute (la vente est creee), puis :
 *  1. refus du serveur : la vente a ete terminee ailleurs entre-temps (statut passe a is_Closed en base, puis remis) ;
 *     le produit suivant est tape puis Entree ;
 *  2. panne du serveur : la reponse de l'ajout revient en erreur 500 (reponse remplacee dans le navigateur) ; pendant
 *     l'attente, un autre produit est tape puis Entree, comme un scan rapide.
 * Controles :
 *  - boite « Produit non ajouté », qui nomme le produit tape et donne le motif (refus) ou la cause et la suite (panne) ;
 *  - grille = base, le produit refuse absent, aucune ligne en double ;
 *  - apres OK : saisie liberee (champs ni en lecture seule ni en attente), curseur dans le champ quantite (refus) ;
 *  - le produit tape pendant l'attente : ajoute une seule fois, ou bien encore dans le champ produit, jamais perdu en silence.
 * Donnees : produits de test, ventes notees puis retirees par le nettoyage (marque ZZE2E).
 *   BASE=http://localhost:11090/prestige node src/test/e2e/vente/test-vente-ajout-refuse-0312.js
 */
const C = require('../audits/commun');
const L = require('../ligne-comptant/commun');
const { ok, q } = C;
const vues = L.vues;

const MODES = (process.env.MODES || 'actuel,simple,mieux').split(',');
const QTE = 'doventemanager #contenu [xtype=fieldcontainer] #qtyField';

async function taperProduit(p, cip) {
  await vues.cliquer(p, L.CHAMP_PRODUIT);
  await p.keyboard.press('Control+A');
  await p.keyboard.type(cip, { delay: 15 });
}

/* boite visible : titre et texte */
const boite = (p) => p.evaluate(() => {
  const m = Ext.ComponentQuery.query('messagebox').find((x) => x.isVisible());
  return m ? { titre: m.title || (m.header && m.header.title && m.header.title.text) || '', texte: m.msg && m.msg.el ? m.msg.el.dom.textContent : m.el.dom.textContent } : null;
});

/* journal de toutes les boites montrees (titre + debut du texte) */
async function journalBoites(p) {
  await p.evaluate(() => {
    window.__boites = [];
    const tour = () => {
      const m = Ext.ComponentQuery.query('messagebox').find((x) => x.isVisible());
      const t = m ? m.el.dom.textContent.slice(0, 60) : '';
      if (t && window.__boites[window.__boites.length - 1] !== t) { window.__boites.push(t); }
      requestAnimationFrame(tour);
    };
    requestAnimationFrame(tour);
  });
}

async function attendreBoite(p) {
  await p.waitForFunction(() => Ext.ComponentQuery.query('messagebox').some((x) => x.isVisible() && !/^\s*En cours de traitement/.test(x.el.dom.textContent)), null, { timeout: 20000 });
  return boite(p);
}

/* OK clique a la souris, comme la caissiere */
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

const etatSaisie = (p) => p.evaluate((s) => {
  const c = Ext.ComponentQuery.query(s.produit)[0], f = Ext.ComponentQuery.query(s.qte)[0];
  const g = Ext.ComponentQuery.query(s.grille)[0];
  return {
    produitLibre: !!c && !c.readOnly && !c.hasCls('vp-attente'),
    qteLibre: !!f && !f.readOnly && !f.hasCls('vp-attente'),
    focusQte: !!(f && f.inputEl && document.activeElement === f.inputEl.dom),
    produitSaisi: c ? String(c.getRawValue() || '') : '',
    lignesGrille: g ? g.getStore().getCount() : null
  };
}, { produit: L.CHAMP_PRODUIT, qte: QTE, grille: L.GRILLE });

const lignesBase = (id) => q(`SELECT lg_FAMILLE_ID FROM t_preenregistrement_detail WHERE lg_PREENREGISTREMENT_ID = '${id}'`)
  .split(/\r?\n/).map((x) => x.trim()).filter(Boolean);

(async () => {
  try {
    C.ouvrirCaisse();
    const P = [0, 1, 2, 3].map((i) => L.produitSimple(90 + i));
    const cips = P.map((x) => L.cip(x));
    ok('Précondition : quatre produits distincts à CIP unique', new Set(P.map((x) => x.id)).size === 4 && cips.every(Boolean), cips.join(','));
    for (const mode of MODES) {
      C.parametre('VENTE_EFFET_CHARGEMENT', mode);
      const sess = await C.connecter();
      const p = sess.p;
      try {
        await p.waitForFunction(() => { const n = Ext.ComponentQuery.query('navigation')[0];
          return n && n.getStore().getRootNode().childNodes.length > 0 && !n.getStore().isLoading(); }, null, { timeout: 120000 });
        await L.nouvelleVente(p);
        await taperProduit(p, cips[0]);
        const r0 = p.waitForResponse((r) => /\/vente\/add\/(vno|item)/.test(r.url()), { timeout: 60000 });
        await p.keyboard.press('Enter');
        await r0;
        await p.waitForTimeout(500);
        const id = await L.venteCourante(p);
        L.noterVente(id);
        ok(`[${mode}] premier produit ajouté, vente créée`, !!id && lignesBase(id).length === 1, String(id));

        /* 1. refus du serveur : vente terminee ailleurs */
        const statut = q(`SELECT str_STATUT FROM t_preenregistrement WHERE lg_PREENREGISTREMENT_ID = '${id}'`).trim();
        C.exec(`UPDATE t_preenregistrement SET str_STATUT = 'is_Closed' WHERE lg_PREENREGISTREMENT_ID = '${id}'`);
        let b1;
        try {
          await taperProduit(p, cips[1]);
          await p.keyboard.press('Enter');
          b1 = await attendreBoite(p);
        } finally {
          C.exec(`UPDATE t_preenregistrement SET str_STATUT = '${statut}' WHERE lg_PREENREGISTREMENT_ID = '${id}'`);
        }
        ok(`[${mode}] refus : boîte « Produit non ajouté » qui nomme le produit tapé et donne le motif`,
          !!b1 && b1.titre === 'Produit non ajouté' && b1.texte.includes(cips[1]) && /n'a pas été ajouté/.test(b1.texte) && /vente/i.test(b1.texte.split('ajouté à la vente.')[1] || ''),
          JSON.stringify(b1));
        const e1 = await etatSaisie(p);
        const l1 = lignesBase(id);
        ok(`[${mode}] refus : grille = base, une seule ligne, produit refusé absent`, e1.lignesGrille === 1 && l1.length === 1 && !l1.includes(P[1].id), JSON.stringify({ e1, l1 }));
        await cliquerOk(p);
        const e1b = await etatSaisie(p);
        ok(`[${mode}] refus : après OK, saisie libérée et curseur dans la quantité`, e1b.produitLibre && e1b.qteLibre && e1b.focusQte, JSON.stringify(e1b));

        /* 2. panne du serveur (500), avec un produit tape pendant l'attente */
        let panne = false;
        await p.route(/\/vente\/add\/item/, async (r) => {
          if (!panne) { panne = true; await new Promise((ok2) => setTimeout(ok2, 1500)); return r.fulfill({ status: 500, contentType: 'application/json', body: '{}' }); }
          return r.continue();
        });
        await journalBoites(p);
        await taperProduit(p, cips[2]);
        await p.keyboard.press('Enter');
        await p.waitForTimeout(150);
        /* scan rapide pendant l'attente : la douchette tape la ou est le curseur, sans clic */
        await p.keyboard.type(cips[3], { delay: 5 });
        await p.keyboard.press('Enter');
        const b2 = await attendreBoite(p).catch(() => null);
        console.log(`NOTE  [${mode}] boîtes montrées : ${JSON.stringify(await p.evaluate(() => window.__boites))}`);
        ok(`[${mode}] panne : boîte « Produit non ajouté » qui nomme le produit, le code et la suite à donner`,
          !!b2 && b2.titre === 'Produit non ajouté' && b2.texte.includes(cips[2]) && /code 500/.test(b2.texte) && /validez à nouveau/.test(b2.texte),
          JSON.stringify(b2));
        await cliquerOk(p);
        await p.waitForTimeout(2500);
        /* une boite de plus si le produit tape pendant l'attente a lui aussi echoue */
        if (await boite(p)) { await cliquerOk(p); }
        await p.unroute(/\/vente\/add\/item/);
        const e2 = await etatSaisie(p);
        const l2 = lignesBase(id);
        const p3 = l2.filter((x) => x === P[3].id).length;
        ok(`[${mode}] panne : grille = base, produit en panne absent, aucune ligne en double`,
          e2.lignesGrille === l2.length && !l2.includes(P[2].id) && new Set(l2).size === l2.length, JSON.stringify({ e2, l2 }));
        ok(`[${mode}] panne : après OK, saisie libérée`, e2.produitLibre && e2.qteLibre, JSON.stringify(e2));
        /* « actuel » : la boite d'attente est modale, la frappe pendant l'attente s'y perd (comportement d'origine, note) */
        const garde = mode === 'actuel' || p3 === 1 || e2.produitSaisi.includes(cips[3]);
        console.log(`NOTE  [${mode}] produit tapé pendant l'attente : ${p3 === 1 ? 'ajouté après la panne' : (e2.produitSaisi.includes(cips[3]) ? 'resté dans le champ produit' : 'ni ajouté ni dans le champ')}`);
        if (mode !== 'actuel') ok(`[${mode}] produit tapé pendant l'attente : ajouté une fois ou visible dans le champ, jamais perdu en silence`, garde, JSON.stringify({ p3, saisi: e2.produitSaisi }));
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
