/* VENTE, retour du 06/12/2026 (session principale) : « un code colle au clic droit (Coller) dans la recherche d'article
 * de la vente ne lance aucune recherche ». La liste de la recherche n'etait lancee que par le relachement d'une touche
 * (keyup d'ExtJS) : un collage a la souris n'en produit aucun ; l'utilisateur colle et ne voit rien.
 *
 * Vrai chemin : vente comptant ouverte, champ « Produit ». Controles :
 *  1. collage sans touche (clic droit > Coller ; Playwright insertText) du CIP d'un produit : une recherche part, une
 *     seule, et la liste propose le produit ; de meme pour le code d'un kit et pour un nom ;
 *  2. Ctrl+V : une seule recherche (pas de double recherche collage + touche), liste remplie ;
 *  3. frappe ordinaire : la derniere saisie est cherchee une seule fois ; une lettre seule ne lance rien ;
 *  4. collage puis Entree : le produit est ajoute une fois (QD 1), la liste se referme, champ vide ;
 *  5. scan rapide (douchette : CIP tape a 5 ms par caractere puis Entree) : ajoute une fois, aucune recherche de la
 *     liste en plus ; collage du kit puis Entree : kit ajoute (une ligne par produit) ;
 *  6. rapprochement : grille = base (lignes, quantites) ;
 *  7. ergonomie : apres un collage, la liste est visible et sa premiere ligne cliquable a 1280x600, 1366x768, 1920x1080.
 * Jeu d'essai retire (kit ZZK, vente du test, stocks et parametres remis).
 */
const K = require('../kit/commun-kit');
const { L, A, q, exec, ok, vues } = K;
const { grille, ligneDe } = require('../kit/vente-kit');

const CHAMP = L.CHAMP_PRODUIT;

async function observer(p) {
  const recherches = [];
  p.on('request', (r) => {
    if (/\/api\/v1\/vente\/search/.test(r.url())) {
      const m = /[?&]query=([^&]*)/.exec(r.url());
      recherches.push(m ? decodeURIComponent(m[1].replace(/\+/g, ' ')) : '');
    }
  });
  return recherches;
}

async function vider(p, recherches) {
  await vues.cliquer(p, CHAMP);
  await p.keyboard.press('Control+A');
  await p.keyboard.press('Delete');
  await p.keyboard.press('Escape');
  await p.waitForTimeout(1200);
  recherches.length = 0;
}

const liste = (p) => p.evaluate(() => Array.from(document.querySelectorAll('.vente-recherche-produit .x-boundlist-item'))
  .filter((x) => x.offsetParent !== null).map((x) => x.textContent.replace(/\s+/g, ' ').trim()));

/* attend la fin des recherches (reponse + rendu) apres un geste */
async function apres(p) {
  await p.waitForTimeout(2200);
}

(async () => {
  let sess = null;
  try {
    K.nettoyerKits();
    K.accorderDroits();
    K.parametreKit(1);
    A.parametre('FORCER_STOCK_VENTE', '0');
    const P = [L.produitSimple(73), L.produitSimple(74), L.produitSimple(75)];
    A.ouvrirCaisse();
    const suf = Date.now().toString().slice(-5);
    const CODE = K.PREFIXE + 'C' + suf, NOM = 'ZZK COLLAGE ' + suf;
    sess = await L.connecterEtOuvrirVente();
    const { p, api } = sess;
    await p.setViewportSize({ width: 1366, height: 768 });
    const c = await api('POST', '../api/v1/kits', { code: CODE, libelle: NOM, composants: [{ produitId: P[1].id, quantite: 2 }, { produitId: P[2].id, quantite: 1 }] });
    ok('Préparation : kit créé', c.success === true, JSON.stringify(c).slice(0, 200));
    const recherches = await observer(p);
    const cip0 = L.cip(P[0]);
    const nom0 = q(`SELECT str_NAME FROM t_famille WHERE lg_FAMILLE_ID = '${P[0].id}'`);

    /* 1. collage sans touche */
    await vider(p, recherches);
    await p.keyboard.insertText(cip0);
    await apres(p);
    let l = await liste(p);
    ok('1. Collage sans touche du CIP : une recherche lancée, une seule', recherches.length === 1 && recherches[0] === cip0, JSON.stringify(recherches));
    ok('1. Collage sans touche du CIP : la liste propose le produit', l.some((x) => x.includes(cip0)), JSON.stringify(l));

    await vider(p, recherches);
    await p.keyboard.insertText(CODE);
    await apres(p);
    l = await liste(p);
    ok('1. Collage sans touche du code du kit : une recherche, le kit proposé', recherches.length === 1 && l.some((x) => x.includes(NOM)), JSON.stringify(recherches) + ' ' + JSON.stringify(l));

    await vider(p, recherches);
    await p.keyboard.insertText(nom0);
    await apres(p);
    l = await liste(p);
    ok('1. Collage sans touche d\'un nom : une recherche, le produit proposé', recherches.length === 1 && l.some((x) => x.includes(cip0)), JSON.stringify(recherches) + ' ' + JSON.stringify(l).slice(0, 300));

    /* 1b. clic droit > Coller tel que le navigateur le joue : evenement « paste », puis insertion (ExtJS ecoutait deja
       « paste » : ce cas passait avant ; contre-verification de Codex). insertText seul = insertion sans « paste »
       (glisser-deposer, dictee, remplissage automatique) : le cas qui echouait. */
    await vider(p, recherches);
    await p.evaluate((s) => { const el = Ext.ComponentQuery.query(s)[0].inputEl.dom;
      el.dispatchEvent(new ClipboardEvent('paste', { bubbles: true, cancelable: true })); }, CHAMP);
    await p.keyboard.insertText(CODE);
    await apres(p);
    l = await liste(p);
    ok('1b. Clic droit > Coller (paste puis insertion) du code du kit : une seule recherche, kit proposé', recherches.length === 1 && l.some((x) => x.includes(NOM)), JSON.stringify(recherches) + ' ' + JSON.stringify(l));

    /* 2. Ctrl+V */
    await p.context().grantPermissions(['clipboard-read', 'clipboard-write']);
    await p.evaluate((t) => navigator.clipboard.writeText(t), cip0);
    await vider(p, recherches);
    await p.keyboard.press('Control+V');
    await apres(p);
    l = await liste(p);
    ok('2. Ctrl+V : une seule recherche (pas de double recherche)', recherches.length === 1 && recherches[0] === cip0, JSON.stringify(recherches));
    ok('2. Ctrl+V : la liste propose le produit', l.some((x) => x.includes(cip0)), JSON.stringify(l));

    /* 3. frappe ordinaire */
    await vider(p, recherches);
    await p.keyboard.type(cip0, { delay: 120 });
    await apres(p);
    ok('3. Frappe : la saisie finale cherchée une seule fois', recherches.filter((x) => x === cip0).length === 1, JSON.stringify(recherches));
    await vider(p, recherches);
    await p.keyboard.type('A', { delay: 50 });
    await apres(p);
    ok('3. Une lettre seule ne lance aucune recherche (3 caractères minimum)', recherches.length === 0, JSON.stringify(recherches));

    /* 4. collage puis Entree */
    await vider(p, recherches);
    await p.keyboard.insertText(cip0);
    await p.waitForTimeout(150);
    let rep = p.waitForResponse((r) => /\/vente\/add\/(item|vno)|\/vente\/(findone)/.test(r.url()), { timeout: 30000 }).catch(() => null);
    await p.keyboard.press('Enter');
    await rep;
    await p.waitForTimeout(2500);
    /* quantite : Entree dans le champ quantite (chemin habituel) */
    if (await p.evaluate(() => { const qf = Ext.ComponentQuery.query('doventemanager #contenu [xtype=fieldcontainer] #qtyField')[0]; return !!(qf && qf.hasFocus); })) {
      rep = p.waitForResponse((r) => /\/vente\/add\//.test(r.url()), { timeout: 30000 }).catch(() => null);
      await p.keyboard.press('Enter');
      await rep;
      await p.waitForTimeout(1500);
    }
    let g = await grille(p);
    ok('4. Collage puis Entrée : produit ajouté une fois, QD 1', !!ligneDe(g, P[0]) && ligneDe(g, P[0]).qd === 1 && g.filter((x) => x.produit === P[0].id).length === 1, JSON.stringify(g));
    ok('4. Liste refermée, champ produit vide', (await liste(p)).length === 0
      && (await p.evaluate((s) => Ext.ComponentQuery.query(s)[0].getRawValue(), CHAMP)) === '');

    /* 5. scan rapide */
    await vider(p, recherches);
    await p.keyboard.type(cip0, { delay: 5 });
    rep = p.waitForResponse((r) => /\/vente\/add\/(item|vno)|\/vente\/(findone)/.test(r.url()), { timeout: 30000 }).catch(() => null);
    await p.keyboard.press('Enter');
    await rep;
    await p.waitForTimeout(2500);
    if (await p.evaluate(() => { const qf = Ext.ComponentQuery.query('doventemanager #contenu [xtype=fieldcontainer] #qtyField')[0]; return !!(qf && qf.hasFocus); })) {
      rep = p.waitForResponse((r) => /\/vente\/add\//.test(r.url()), { timeout: 30000 }).catch(() => null);
      await p.keyboard.press('Enter');
      await rep;
      await p.waitForTimeout(1500);
    }
    g = await grille(p);
    ok('5. Scan rapide : même produit porté à QD 2, une seule ligne', !!ligneDe(g, P[0]) && ligneDe(g, P[0]).qd === 2 && g.filter((x) => x.produit === P[0].id).length === 1, JSON.stringify(g));
    ok('5. Scan rapide : aucune recherche de la liste en plus', recherches.length === 0, JSON.stringify(recherches));

    await vider(p, recherches);
    await p.keyboard.insertText(CODE);
    await p.waitForTimeout(150);
    rep = p.waitForResponse((r) => /\/vente\/kit\/ajouter/.test(r.url()), { timeout: 30000 }).catch(() => null);
    await p.keyboard.press('Enter');
    await rep;
    await p.waitForTimeout(2500);
    g = await grille(p);
    ok('5. Collage du code du kit puis Entrée : kit ajouté (QD 2 et 1)', !!ligneDe(g, P[1]) && ligneDe(g, P[1]).qd === 2 && !!ligneDe(g, P[2]) && ligneDe(g, P[2]).qd === 1, JSON.stringify(g));

    /* 6. rapprochement grille = base */
    const venteId = await p.evaluate(() => { const v = testextjs.app.getController('VenteCtr').current; return v ? v.lgPREENREGISTREMENTID : null; });
    if (venteId && !A.etat.ventes.includes(venteId)) { A.etat.ventes.push(venteId); }
    const base = q(`SELECT lg_FAMILLE_ID, int_QUANTITY FROM t_preenregistrement_detail WHERE lg_PREENREGISTREMENT_ID = '${venteId}' ORDER BY lg_FAMILLE_ID`)
      .replace(/\r/g, '').split('\n').filter(Boolean).map((x) => x.replace('\t', 'x'));
    const ecran = g.map((x) => x.produit + 'x' + x.qd).sort();
    ok('6. Rapprochement : grille = base, 3 lignes (QD 2, 2, 1), ni plus ni moins', JSON.stringify(base.sort()) === JSON.stringify(ecran) && base.length === 3, JSON.stringify(ecran) + ' / ' + JSON.stringify(base));

    /* 7. ergonomie */
    for (const [w, h] of [[1280, 600], [1366, 768], [1920, 1080]]) {
      await p.setViewportSize({ width: w, height: h });
      await p.waitForTimeout(500);
      await vider(p, recherches);
      await p.keyboard.insertText(cip0);
      await apres(p);
      const v = await p.evaluate(() => {
        const it = Array.from(document.querySelectorAll('.vente-recherche-produit .x-boundlist-item')).filter((x) => x.offsetParent !== null)[0];
        if (!it) { return { ok: false }; }
        const r = it.getBoundingClientRect();
        const dessus = document.elementFromPoint(r.left + Math.min(40, r.width / 2), r.top + r.height / 2);
        return { ok: r.bottom <= window.innerHeight && r.top >= 0 && !!dessus && it.contains(dessus), haut: Math.round(r.top), bas: Math.round(r.bottom) };
      });
      ok(`7. [${w}x${h}] après collage : liste visible, première ligne cliquable`, v.ok, JSON.stringify(v));
    }
    await vider(p, recherches);
    ok('Aucune erreur JavaScript', sess.erreurs.length === 0, sess.erreurs.join(' | '));
  } catch (e) {
    ok('Exécution sans exception', false, e && e.stack);
  } finally {
    if (sess) { await sess.b.close().catch(() => {}); }
    try { K.nettoyerKits(); A.nettoyer(); } catch (e) { console.log('nettoyage : ' + e.message); }
    process.exit(A.bilan() ? 1 : 0);
  }
})();
