/* RECHERCHE D'ARTICLE : LA LISTE NE S'OUVRE QU'AVEC SES RESULTATS ; AVERTISSEMENT DE MONTANT SUR DEUX LIGNES
 * (retours du 04/12, point 6).
 *
 * 6a. Constat (video 0:09) : en tapant « ca c », la liste s'ouvrait vide, avec seulement la barre « Page 1 sur 1 »,
 *     avant les resultats. La recherche est ralentie de 1,2 s pour rendre l'attente observable ; un echantillonneur
 *     pose dans la page releve l'etat de la liste a chaque image (requestAnimationFrame) pendant la frappe et l'attente.
 *     Controles, dans les modes « mieux » et « simple » de VENTE_EFFET_CHARGEMENT :
 *       - aucune image ou la liste est ouverte sans ligne et sans « Pas de donnees trouvees » ;
 *       - a la reponse, la liste montre exactement les articles renvoyes par le serveur (rapprochement ecran / reponse,
 *         ligne par ligne, CIP et libelle), et s'ouvre au plus 300 ms apres la reponse (pas de perte de vitesse) ;
 *       - recherche sans resultat : la liste s'ouvre sur « Pas de donnees trouvees », jamais vide avant ;
 *       - page suivante de la liste : page 2 = reponse du serveur, liste toujours ouverte ;
 *       - Echap pendant l'attente : la liste ne s'ouvre pas a la reponse ;
 *       - Entree : fleche bas + Entree sur la liste, quantite 12 tapee, Entree : ligne ajoutee (base : produit, qte 12) ;
 *       - scanner : CIP tape a 5 ms par touche + Entree : ligne ajoutee (base), liste jamais ouverte vide.
 *     Mode « actuel » : chemin d'ExtJS d'origine (voile « Recherche... ») ; seuls les resultats et l'Entree sont
 *     controles, l'ouverture avant la reponse y est notee.
 * 6b. Avertissement « montant saisi inferieur » (especes sous le net, Entree) : 2 lignes exactement, la seconde finit
 *     par « F ? » (pas de « ? » isole), aucun texte coupe, fenetre et boutons dans l'ecran a 1280 x 600 et 1366 x 768 ;
 *     net de 12 boites + 1 (5 chiffres). Reponse « Non » : la vente reste en cours, curseur dans le montant recu.
 * Ventes du test et stocks remis par A.nettoyer().
 *   BASE=http://localhost:15090/prestige node src/test/e2e/vente/test-recherche-liste-reponse-0412.js
 */
const A = require('../audits/commun');
const L = require('../ligne-comptant/commun');
const { ok, q } = A;
const vues = L.vues;
const MODES = (process.env.MODES || 'mieux,simple,actuel').split(',');
const DELAI = 1200;

/* lignes de la liste visibles, avec l'etat de la liste */
const liste = (p) => p.evaluate(() => {
  const l = Array.from(document.querySelectorAll('.x-boundlist.vente-recherche-produit')).find((e) => e.offsetParent !== null && getComputedStyle(e).visibility !== 'hidden');
  if (!l) { return { ouverte: false, lignes: [] }; }
  const lignes = Array.from(l.querySelectorAll('.x-boundlist-item')).filter((e) => e.offsetParent !== null).map((e) => e.textContent.replace(/\s+/g, ' ').trim());
  return { ouverte: true, lignes, vide: /Pas de donn/i.test(l.textContent), page: (l.querySelector('.x-toolbar') || {}).textContent || '' };
});

/* echantillonneur : etat de la liste a chaque image, horodate (performance.now) */
const poserEchantillonneur = (p) => p.evaluate(() => {
  window.__echantillons = [];
  window.__echantillonne = true;
  /* heure d'arrivee de chaque reponse de recherche, relevee dans la page (fin de la requete, avant le rappel d'ExtJS) */
  if (!window.__xhrMarque) {
    window.__xhrMarque = true;
    const ouvrir = XMLHttpRequest.prototype.open;
    XMLHttpRequest.prototype.open = function (m, u) {
      if (/\/vente\/search/.test(String(u))) {
        this.addEventListener('readystatechange', function () { if (this.readyState === 4) { window.__tReponse = performance.now(); } });
      }
      return ouvrir.apply(this, arguments);
    };
  }
  const tour = () => {
    if (!window.__echantillonne) { return; }
    const l = Array.from(document.querySelectorAll('.x-boundlist.vente-recherche-produit')).find((e) => e.offsetParent !== null && getComputedStyle(e).visibility !== 'hidden');
    const masque = l && Array.from(document.querySelectorAll('.x-mask')).some((m) => m.offsetParent !== null && getComputedStyle(m).visibility !== 'hidden' && l.contains(m));
    window.__echantillons.push({ t: performance.now(), ouverte: !!l, lignes: l ? l.querySelectorAll('.x-boundlist-item').length : 0,
      vide: l ? /Pas de donn/i.test(l.textContent) : false, masque: !!masque });
    requestAnimationFrame(tour);
  };
  requestAnimationFrame(tour);
});
const lireEchantillons = (p) => p.evaluate(() => { window.__echantillonne = false; return window.__echantillons; });

(async () => {
  let sess = null;
  try {
    A.ouvrirCaisse();
    const P = [L.produitSimple(31), L.produitSimple(32)];
    const nom0 = q(`SELECT str_NAME FROM t_famille WHERE lg_FAMILLE_ID = '${P[0].id}'`);
    const cip1 = L.cip(P[1]);
    /* clef « mot + espace + initiale », comme « ca c » : 1er mot, espace, 1re lettre du 2e mot (debut du libelle) */
    const mots = nom0.split(/\s+/).filter(Boolean);
    const clef = mots.length > 1 ? mots[0] + ' ' + mots[1].slice(0, 1) : nom0.slice(0, 4);
    ok('Précondition : clef de recherche de 4 caractères au moins', clef.length >= 3, JSON.stringify({ nom0, clef }));
    /* recherche qui donne plusieurs pages : 3 premieres lettres d'un nom frequent */
    const cleLarge = q("SELECT LEFT(str_NAME, 3) k FROM t_famille WHERE str_STATUT = 'enable' AND str_NAME REGEXP '^[A-Z]{3}' GROUP BY k ORDER BY COUNT(*) DESC LIMIT 1");

    for (const mode of MODES) {
      A.parametre('VENTE_EFFET_CHARGEMENT', mode);
      sess = await L.connecterEtOuvrirVente();
      const p = sess.p;
      await p.setViewportSize({ width: 1280, height: 600 });
      await p.waitForTimeout(800);
      /* recherche ralentie ; chaque reponse est gardee (corps et heure dans la page) */
      const reponses = [];
      await p.route(/\/api\/v1\/vente\/search/, async (r) => {
        await new Promise((x) => setTimeout(x, DELAI));
        const rep = await r.fetch();
        const corps = await rep.text();
        reponses.push({ url: r.request().url(), corps: JSON.parse(corps) });
        await r.fulfill({ response: rep, body: corps });
      });
      const attendreReponse = async (n) => { for (let i = 0; i < 100 && reponses.length < n; i++) { await p.waitForTimeout(100); } };

      /* ---- 1. frappe « xx y » : jamais de liste vide ouverte ; resultats = reponse du serveur ---- */
      await vues.cliquer(p, L.CHAMP_PRODUIT);
      await poserEchantillonneur(p);
      await p.keyboard.type(clef, { delay: 90 });
      await attendreReponse(1);
      await p.waitForFunction(() => Array.from(document.querySelectorAll('.x-boundlist.vente-recherche-produit .x-boundlist-item')).some((e) => e.offsetParent !== null),
        null, { timeout: 15000 }).catch(() => {});
      await p.waitForTimeout(300);
      const ech = await lireEchantillons(p);
      const tRep = await p.evaluate(() => window.__tReponse || 0);
      const videsOuvertes = ech.filter((e) => e.ouverte && e.lignes === 0 && !e.vide && !e.masque).length;
      const ouvertesAvant = ech.filter((e) => e.ouverte && e.t < tRep).length;
      const ecran = await liste(p);
      const dernier = reponses[reponses.length - 1];
      const attendu = (dernier ? dernier.corps.data : []).filter((x) => !String(x.strNAME || '').toUpperCase().startsWith('RV '))
        .map((x) => String(x.intCIP) + '|' + String(x.strNAME).replace(/\s+/g, ' ').trim());
      const vu = ecran.lignes.map((t) => t);
      const rapproche = attendu.length === vu.length && attendu.every((a, i) => { const [c, n] = a.split('|'); return vu[i].indexOf(c) >= 0 && vu[i].indexOf(n) >= 0; });
      if (mode === 'actuel') {
        console.log(`NOTE  [actuel] images où la liste est ouverte avant la réponse : ${ouvertesAvant} (voile « Recherche... », chemin d'origine)`);
      } else {
        ok(`[${mode}] frappe « ${clef} » : la liste ne s'ouvre jamais vide (sans ligne ni « Pas de données trouvées »)`, videsOuvertes === 0,
          `images échantillonnées ${ech.length}, ouvertes vides ${videsOuvertes}`);
        ok(`[${mode}] frappe « ${clef} » : la liste reste fermée jusqu'à la réponse`, ouvertesAvant === 0, 'images ouvertes avant la réponse : ' + ouvertesAvant);
        const premiere = ech.find((e) => e.ouverte && e.t >= tRep);
        ok(`[${mode}] la liste s'ouvre au plus 300 ms après la réponse`, premiere && tRep && premiere.t - tRep <= 300, premiere ? Math.round(premiere.t - tRep) + ' ms' : 'jamais ouverte');
      }
      ok(`[${mode}] résultats affichés = réponse du serveur, ligne par ligne (CIP et libellé)`, ecran.ouverte && rapproche && vu.length > 0,
        JSON.stringify({ attendus: attendu.length, vus: vu.length, ex: vu.slice(0, 2) }));
      ok(`[${mode}] l'article cherché est dans la liste`, vu.some((t) => t.indexOf(nom0.replace(/\s+/g, ' ').trim()) >= 0), nom0);

      /* ---- 2. Entree : fleche bas, Entree, quantite 12 (3 modes x 12 < stock d'essai de 50), Entree : ligne ajoutee ---- */
      const idx = vu.findIndex((t) => t.indexOf(nom0.replace(/\s+/g, ' ').trim()) >= 0);
      for (let i = 0; i <= idx; i++) { await p.keyboard.press('ArrowDown'); await p.waitForTimeout(60); }
      /* la premiere fleche peut seulement poser la selection sur la 1re ligne (autoSelect) */
      const surligne = await p.evaluate(() => { const l = document.querySelector('.x-boundlist.vente-recherche-produit .x-boundlist-item.x-boundlist-item-over, .x-boundlist.vente-recherche-produit .x-boundlist-selected'); return l ? l.textContent : ''; });
      if (surligne.indexOf(nom0.trim().slice(0, 10)) < 0) { await p.keyboard.press('ArrowUp'); await p.waitForTimeout(60); }
      await p.keyboard.press('Enter');
      await p.waitForFunction(() => { const f = Ext.ComponentQuery.query('doventemanager #contenu [xtype=fieldcontainer] #qtyField')[0]; return f && document.activeElement === f.inputEl.dom; }, null, { timeout: 10000 }).catch(() => {});
      /* le champ selectionne son texte 100 ms apres le focus (focus(true, 100)) : une frappe trop tot est remplacee ;
       * on relit et on retape, comme la caissiere qui voit sa saisie */
      for (let essai = 0; essai < 3; essai++) {
        await p.waitForTimeout(250);
        await p.keyboard.press('Control+A');
        await p.keyboard.type('12', { delay: 40 });
        if (await p.evaluate(() => String(Ext.ComponentQuery.query('doventemanager #contenu [xtype=fieldcontainer] #qtyField')[0].getRawValue())) === '12') { break; }
      }
      const ajout = p.waitForResponse((r) => /\/vente\/add\/(vno|item)/.test(r.url()), { timeout: 30000 }).catch(() => null);
      await p.keyboard.press('Enter');
      await ajout;
      await p.waitForTimeout(1500);
      const idV = await L.venteCourante(p);
      L.noterVente(idV);
      const l0 = idV ? q(`SELECT IFNULL(SUM(int_QUANTITY), 0) FROM t_preenregistrement_detail WHERE lg_PREENREGISTREMENT_ID = '${idV}' AND lg_FAMILLE_ID = '${P[0].id}'`) : '0';
      ok(`[${mode}] Entrée sur la liste puis quantité 12 : ligne ajoutée (base : 12)`, l0 === '12', 'quantité en base : ' + l0);

      /* ---- 3. scanner : CIP a 5 ms par touche + Entree ---- */
      await vues.cliquer(p, L.CHAMP_PRODUIT);
      await poserEchantillonneur(p);
      const nRep = reponses.length;
      const ajout2 = p.waitForResponse((r) => /\/vente\/add\/(vno|item)/.test(r.url()), { timeout: 30000 }).catch(() => null);
      await p.keyboard.type(cip1, { delay: 5 });
      await p.keyboard.press('Enter');
      await ajout2;
      await p.waitForTimeout(DELAI + 1200);
      const ech2 = await lireEchantillons(p);
      const l1 = q(`SELECT IFNULL(SUM(int_QUANTITY), 0) FROM t_preenregistrement_detail WHERE lg_PREENREGISTREMENT_ID = '${idV}' AND lg_FAMILLE_ID = '${P[1].id}'`);
      ok(`[${mode}] scanner (CIP + Entrée) : une boîte ajoutée (base : 1)`, l1 === '1', 'quantité en base : ' + l1);
      if (mode !== 'actuel') {
        ok(`[${mode}] scanner : la liste ne s'ouvre jamais vide`, ech2.filter((e) => e.ouverte && e.lignes === 0 && !e.vide && !e.masque).length === 0,
          'images ' + ech2.length + ', recherches parties ' + (reponses.length - nRep));
        ok(`[${mode}] scanner : la liste reste fermée après l'ajout`, !(await liste(p)).ouverte);
      }

      /* ---- 4. recherche sans resultat : « Pas de donnees trouvees » a la reponse, jamais vide avant ---- */
      await vues.cliquer(p, L.CHAMP_PRODUIT);
      await p.keyboard.press('Control+A');
      await poserEchantillonneur(p);
      await p.keyboard.type('ZQXWZQ', { delay: 60 });
      const aucun = await p.waitForFunction(() => Array.from(document.querySelectorAll('.x-boundlist.vente-recherche-produit'))
        .some((e) => e.offsetParent !== null && /Pas de donn/i.test(e.textContent)), null, { timeout: 15000 }).then(() => true).catch(() => false);
      const ech3 = await lireEchantillons(p);
      ok(`[${mode}] recherche sans résultat : « Pas de données trouvées » à la réponse`, aucun);
      if (mode !== 'actuel') {
        ok(`[${mode}] recherche sans résultat : jamais de liste vide sans le message`, ech3.filter((e) => e.ouverte && e.lignes === 0 && !e.vide && !e.masque).length === 0);
      }
      await p.keyboard.press('Escape');

      /* ---- 5. Echap pendant l'attente : la liste ne s'ouvre pas a la reponse ---- */
      await vues.cliquer(p, L.CHAMP_PRODUIT);
      await p.keyboard.press('Control+A');
      const n5 = reponses.length;
      await p.keyboard.type(cleLarge, { delay: 60 });
      await p.waitForTimeout(700); /* la recherche part (delai de frappe d'ExtJS), sa reponse est encore attendue */
      await p.keyboard.press('Escape');
      for (let i = 0; i < 40 && reponses.length <= n5; i++) { await p.waitForTimeout(100); }
      await p.waitForTimeout(500);
      if (mode !== 'actuel') {
        ok(`[${mode}] Échap pendant la recherche : la liste ne s'ouvre pas à la réponse`, !(await liste(p)).ouverte, 'réponses reçues : ' + (reponses.length - n5));
      }

      /* ---- 6. page suivante de la liste : page 2 = reponse du serveur ---- */
      await vues.cliquer(p, L.CHAMP_PRODUIT);
      await p.keyboard.press('Control+A');
      const n6a = reponses.length;
      await p.keyboard.type(cleLarge, { delay: 60 });
      for (let i = 0; i < 60 && reponses.length <= n6a; i++) { await p.waitForTimeout(100); }
      await p.waitForFunction(() => Array.from(document.querySelectorAll('.x-boundlist.vente-recherche-produit .x-boundlist-item')).some((e) => e.offsetParent !== null), null, { timeout: 15000 }).catch(() => {});
      await p.waitForTimeout(300);
      const page1 = await liste(p);
      const suivant = p.locator('.x-boundlist.vente-recherche-produit .x-tbar-page-next').filter({ visible: true }).first();
      const n6 = reponses.length;
      const pageSuivante = await suivant.count() ? await suivant.click().then(() => true).catch(() => false) : false;
      for (let i = 0; i < 40 && reponses.length <= n6; i++) { await p.waitForTimeout(100); }
      await p.waitForTimeout(500);
      const page2 = await liste(p);
      const rep2 = reponses[reponses.length - 1];
      const attendu2 = rep2 ? rep2.corps.data.filter((x) => !String(x.strNAME || '').toUpperCase().startsWith('RV ')).map((x) => String(x.intCIP)) : [];
      ok(`[${mode}] page suivante de la liste : liste ouverte, page 2 = réponse du serveur`, pageSuivante && page2.ouverte && /page=2|start=15/.test(rep2 ? rep2.url : '')
        && page2.lignes.length === attendu2.length && attendu2.every((c, i) => page2.lignes[i].indexOf(c) >= 0) && page2.lignes[0] !== page1.lignes[0],
        JSON.stringify({ p1: page1.lignes.length, p2: page2.lignes.length, url: rep2 ? rep2.url.replace(/^.*search/, '') : '' }));
      await p.keyboard.press('Escape');
      await p.unroute(/\/api\/v1\/vente\/search/);

      /* ---- 7. (une fois) 6b : avertissement « montant saisi inferieur » ---- */
      if (mode === MODES[0]) {
        for (const [w, h] of [[1280, 600], [1366, 768]]) {
          await p.setViewportSize({ width: w, height: h });
          await p.waitForTimeout(800);
          const net = await p.evaluate(() => { const x = testextjs.app.getController('VenteCtr').getNetAmountToPay(); return x ? Number(x.montantNet) : 0; });
          const recu = Math.max(100, Math.floor(net / 2));
          await vues.cliquer(p, 'doventemanager #contenu #montantRecu');
          await p.keyboard.press('Control+A');
          await p.keyboard.type(String(recu), { delay: 40 });
          await p.keyboard.press('Enter');
          const vu6 = await vues.attendreMessage(p, 'associer un autre mode', 10000).then(() => true).catch(() => false);
          await p.waitForTimeout(400);
          const m = await p.evaluate(() => {
            const box = Ext.ComponentQuery.query('messagebox{isVisible()}')[0];
            const txt = box.el.dom.querySelector('.x-form-display-field, .x-window-text, [id$=msg]') || box.el.dom;
            const range = document.createRange();
            /* lignes reelles : caracteres regroupes par leur milieu vertical (ecart > 8 px = ligne suivante) */
            const lignes = [];
            const walker = document.createTreeWalker(txt, NodeFilter.SHOW_TEXT);
            let n;
            while ((n = walker.nextNode())) {
              for (let i = 0; i < n.textContent.length; i++) {
                range.setStart(n, i); range.setEnd(n, i + 1);
                const r = range.getBoundingClientRect();
                if (!r.height) { continue; }
                const y = (r.top + r.bottom) / 2;
                const l = lignes.find((x) => Math.abs(x.y - y) <= 8);
                if (l) { l.t += n.textContent[i]; } else { lignes.push({ y, t: n.textContent[i] }); }
              }
            }
            lignes.sort((a, b) => a.y - b.y);
            const b = box.el.dom.getBoundingClientRect();
            const boutons = box.query('button{isVisible()}').map((x) => { const r = x.el.dom.getBoundingClientRect(); const c = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2);
              return { t: x.text, dedans: r.bottom <= innerHeight && r.right <= innerWidth && r.left >= 0 && r.top >= 0, recoit: !!c && x.el.dom.contains(c) }; });
            return { lignes: lignes.map((x) => x.t.replace(/\s+/g, ' ').trim()).filter(Boolean), coupe: txt.scrollWidth > txt.clientWidth + 1, fenetre: { l: b.left, r: b.right, t: b.top, bas: b.bottom }, boutons, vw: innerWidth, vh: innerHeight };
          });
          ok(`[${w}x${h}] 6b : avertissement affiché après Entrée sur un montant reçu sous le net (${recu} < ${net})`, vu6);
          ok(`[${w}x${h}] 6b : deux lignes exactement`, m.lignes.length === 2, JSON.stringify(m.lignes));
          ok(`[${w}x${h}] 6b : la seconde ligne finit par « F ? », sans « ? » isolé`, m.lignes.length === 2 && /F ?\?$/.test(m.lignes[1]) && m.lignes.every((x) => x !== '?'), JSON.stringify(m.lignes));
          ok(`[${w}x${h}] 6b : aucun texte coupé, fenêtre et boutons dans l'écran, boutons non recouverts`, !m.coupe && m.fenetre.l >= 0 && m.fenetre.r <= m.vw && m.fenetre.bas <= m.vh
            && m.boutons.length === 2 && m.boutons.every((x) => x.dedans && x.recoit), JSON.stringify(m));
          await vues.repondre(p, 'no');
          await p.waitForTimeout(500);
          const etat = await p.evaluate(() => ({ focus: document.activeElement === Ext.ComponentQuery.query('doventemanager #contenu #montantRecu')[0].inputEl.dom,
            vente: !!testextjs.app.getController('VenteCtr').getCurrent() }));
          ok(`[${w}x${h}] 6b : « Non » : vente toujours en cours, curseur dans le montant reçu`, etat.focus && etat.vente, JSON.stringify(etat));
          ok(`[${w}x${h}] 6b : la vente n'est pas clôturée`, q(`SELECT str_STATUT FROM t_preenregistrement WHERE lg_PREENREGISTREMENT_ID = '${idV}'`) === 'is_Process');
        }
      }
      ok(`[${mode}] aucune erreur JavaScript`, sess.erreurs.length === 0, sess.erreurs.join(' | '));
      await sess.b.close().catch(() => {});
      sess = null;
    }
  } catch (err) {
    ok('Déroulé sans exception', false, err.stack);
  } finally {
    if (sess) { await sess.b.close().catch(() => {}); }
    A.nettoyer();
    process.exit(A.bilan() ? 1 : 0);
  }
})();
