/* GELS DE SAISIE : DELAI ENTRE UNE TOUCHE ET SON AFFICHAGE, DANS « PRODUIT » ET « QUANTITE » (12/12).
 *
 * Constat de l'utilisateur : depuis les changements du 01/12, les lettres et les chiffres tapes a la caisse s'affichent
 * en retard ; avant, non. Ce test tape au clavier comme la caissiere (touche par touche, au rythme d'une frappe
 * ordinaire) et mesure, pour chaque touche, le delai entre la touche (heure de l'evenement clavier, file d'attente du
 * fil principal comprise) et la premiere image dessinee apres l'arrivee du caractere dans le champ.
 *  - « Produit » : un debut de nom d'article tape lettre par lettre (la liste de recherche se remplit pendant la frappe),
 *    REPETITIONS fois ;
 *  - « Quantite » : apres le choix d'un article (CIP tape, Entree), des quantites tapees chiffre par chiffre, sans
 *    valider (aucune ligne ajoutee, aucune vente ecrite en base).
 *  - C. (CAS_C=0 pour l'omettre) une vente de LIGNES lignes tapee d'un trait : CIP, Entree, quantite, Entree, ligne
 *    suivante aussitot ; ce cas ecrit une vente (jeu d'essai ZZAUDIT), retiree par A.nettoyer(). Reglage
 *    VENTE_EFFET_CHARGEMENT pose a EFFET (« mieux » par defaut, comme aux caisses) puis rendu.
 * Plafonds : mediane au plus PLAFOND_MEDIANE ms et 9e decile au plus PLAFOND ms, pour chaque champ.
 *
 * Touches perdues en debut de ligne (defaut anterieur au 01/12, corrige le 12/12) : bloquant ; PERDUES_BLOQUANT=0 pour un constat.
 * Premiere touche de chaque nouvelle ligne (elle attend la reponse de l'ajout) : au plus PLAFOND_PREMIERE ms, mesuree a part.
 * Mesure de temps : verrou global. Chromium, processeur ralenti RALENTI fois (4 par defaut, comme les caisses lentes).
 * Cas A et B : aucune ecriture en base hors la caisse d'essai (ouverte s'il n'y en a pas, puis retiree), aucune ligne validee.
 * SANS_SONDE=1 : la sonde des gels integree est retiree de la page (pour mesurer son propre cout).
 * Avec E2E_SOURCES, une sonde absente de la copie servie est aussi retiree (etat fidele a la date de la copie).
 *
 * Lancement seul :
 *   BASE=http://localhost:15090/prestige E2E_DOMAINE=domain8 [E2E_SOURCES=<webapp>] node gels-vente/test-frappe-affichage-1212.js
 */
const fs = require('fs');
const path = require('path');
const G = require('./commun-gels');
G.verrouiller('frappe produit et quantite', true);
const { A, L } = G;
const { ok, q } = A;

const RALENTI = Number(process.env.RALENTI || 4);
const REPETITIONS = Number(process.env.REPETITIONS || 3);
const RYTHME = Number(process.env.RYTHME || 110); // ms entre deux touches : frappe ordinaire
const PLAFOND = Number(process.env.PLAFOND || 50);
const PLAFOND_MAX = Number(process.env.PLAFOND_MAX || 150);
const MAX_LENTES = Number(process.env.MAX_LENTES || 5);
const PLAFOND_MEDIANE = Number(process.env.PLAFOND_MEDIANE || 34);
const PLAFOND_PREMIERE = Number(process.env.PLAFOND_PREMIERE || 400); // cas C : premiere touche d'une nouvelle ligne

const PAUSE = Number(process.env.PAUSE || 250); // cas C : de la touche Entree a la touche suivante
const LIGNES = Number(process.env.LIGNES || 12); // les plafonds du cas C valent pour 12 lignes
const CAS_C = process.env.CAS_C !== '0';
const EFFET = process.env.EFFET || 'mieux'; // VENTE_EFFET_CHARGEMENT pendant le test (actuel, simple, mieux)
let PRODUITS = [];
const METHODES_C = ['apresAjout', 'verifierInteractions', 'curseurDansRecherche', 'refresh', 'onQtySpecialKey'];
const quantile = (t, x) => { if (!t.length) { return 0; } const s = [...t].sort((a, b) => a - b); return s[Math.min(s.length - 1, Math.floor(x * s.length))]; };
const resume = (t) => ({ n: t.length, mediane: quantile(t, 0.5), d9: quantile(t, 0.9), max: Math.max(0, ...t), plus50: t.filter((x) => x > 50).length });

/* mesure posee dans la page : touche (heure de l'evenement) -> premiere image apres l'evenement input du champ */
const poserMesure = (p) => p.evaluate(() => {
  if (window.__frappe) { return; }
  /* chaque caractere affiche est rapproche de la derniere touche frappee (une touche perdue ne decale pas les suivantes) */
  const f = window.__frappe = { delais: [], derniere: null };
  document.addEventListener('keydown', (e) => { if (e.key.length === 1) { f.derniere = e.timeStamp; } }, true);
  document.addEventListener('input', () => {
    const t = f.derniere;
    if (t === null) { return; }
    f.derniere = null;
    requestAnimationFrame((img) => { f.delais.push(Math.round(Math.max(img, performance.now()) - t)); });
  }, true);
});
const lireDelais = (p) => p.evaluate(() => { const f = window.__frappe; const d = f.delais.splice(0); f.derniere = null; return d; });

(async () => {
  let sess = null;
  try {
    /* le test comptait sur la caisse laissee par un autre (echec de la campagne 39) : il ouvre la sienne, rendue a la fin */
    A.ouvrirCaisse();
    ok('Precondition : caisse ouverte pour le compte d\'essai',
      q("SELECT COUNT(*) FROM t_resume_caisse r JOIN t_user u ON u.lg_USER_ID = r.lg_USER_ID WHERE u.str_LOGIN = '"
        + G.ENV_E2E.LOGIN + "' AND r.str_STATUT = 'is_Using'") !== '0');
    /* article lu sans rien modifier (A.produit reecrit le stock) : actif, en stock, CIP a 7 chiffres et unique ;
       debut de nom : 7 lettres de la designation (donnee produit, rien de nominatif) */
    const [cip, nom] = q("SELECT CONCAT(f.int_CIP, '|', LEFT(REGEXP_REPLACE(f.str_NAME, '[^A-Za-z]', ''), 7)) FROM t_famille f"
      + " JOIN t_famille_stock s ON s.lg_FAMILLE_ID = f.lg_FAMILLE_ID AND s.lg_EMPLACEMENT_ID = '1'"
      + " WHERE f.str_STATUT = 'enable' AND s.int_NUMBER_AVAILABLE > 5 AND f.int_CIP REGEXP '^[0-9]{7}$'"
      + " AND (SELECT COUNT(*) FROM t_famille x WHERE x.int_CIP = f.int_CIP) = 1 AND COALESCE(f.is_scheduled, 0) = 0"
      + " AND LENGTH(REGEXP_REPLACE(f.str_NAME, '[^A-Za-z]', '')) >= 7 ORDER BY f.int_CIP LIMIT 1 OFFSET 20").split('|');
    ok('Precondition : article et debut de nom', !!cip && nom.length >= 5, cip + ' / ' + nom);

    if (CAS_C) {
      /* reglage des caisses (capitale, moaye : « mieux », valeur posee par V8.0.3) ; rendu par A.nettoyer() */
      A.parametre('VENTE_EFFET_CHARGEMENT', EFFET);
      /* cas C : produits du jeu d'essai ZZAUDIT (stock pose puis rendu par A.nettoyer, vente retiree a la fin) */
      PRODUITS = Array.from({ length: LIGNES }, (_, i) => L.produitSimple(130 + i)).map((x) => ({ x, cip: L.cip(x) }));
      ok('Precondition C : ' + LIGNES + ' produits distincts a CIP unique', new Set(PRODUITS.map((y) => y.cip)).size === LIGNES && PRODUITS.every((y) => y.cip));
    }
    const sansSonde = process.env.SANS_SONDE === '1' || (process.env.E2E_SOURCES
      && !fs.existsSync(path.join(process.env.E2E_SOURCES, 'general/resources/js/sonde-gels.js')));
    sess = await G.connecter({ width: 1500, height: 900 }, 'chromium', async (p) => {
      if (sansSonde) { await p.route(/resources\/js\/sonde-gels\.js/, (r) => r.fulfill({ body: '', contentType: 'application/javascript' })); }
    });
    const { p, erreurs } = sess;
    console.log('   effet de chargement ' + EFFET + ', sonde integree ' + (sansSonde ? 'retiree' : 'presente') + (process.env.E2E_SOURCES ? ', sources ' + process.env.E2E_SOURCES : ''));
    const cdp = await p.context().newCDPSession(p);
    await cdp.send('Emulation.setCPUThrottlingRate', { rate: RALENTI });

    await L.nouvelleVente(p);
    await poserMesure(p);
    const produit = [], quantite = [];
    for (let i = 0; i < REPETITIONS; i++) {
      /* « Produit » : debut de nom tape lettre par lettre, puis Echap et champ vide */
      await p.click(await G.selecteur(p, L.CHAMP_PRODUIT));
      await p.keyboard.press('Control+A'); await p.keyboard.press('Backspace');
      await p.waitForTimeout(800); await lireDelais(p);
      await p.keyboard.type(nom, { delay: RYTHME });
      await p.waitForTimeout(1500);
      produit.push(...await lireDelais(p));
      await p.keyboard.press('Escape'); await p.keyboard.press('Control+A'); await p.keyboard.press('Backspace');
      await p.waitForTimeout(1500);
      /* « Quantite » : article choisi par son CIP, puis quantites tapees sans valider */
      await G.choisirProduit(p, cip);
      await lireDelais(p);
      for (const x of ['12', '125', '3', '48']) {
        await p.keyboard.press('Control+A');
        await p.waitForTimeout(300); await lireDelais(p);
        await p.keyboard.type(x, { delay: RYTHME });
        await p.waitForTimeout(600);
        quantite.push(...await lireDelais(p));
      }
      await p.click(await G.selecteur(p, L.CHAMP_PRODUIT));
      await p.keyboard.press('Control+A'); await p.keyboard.press('Backspace');
      await p.waitForTimeout(1000);
    }
    /* C. vente de LIGNES lignes tapee d'un trait, comme a la caisse : CIP, Entree, quantite, Entree, et la ligne suivante
       commence aussitot (apres PAUSE ms) ; chaque touche qui suit un ajout attend derriere le travail d'apres ajout
       (apresAjout, interactions, contre-indications, mises en page) : c'est la touche lente des releves de moaye */
    const enchaine = [], perdues = [], premieres = [];
    if (CAS_C) {
      await L.nouvelleVente(p);
      await poserMesure(p);
      await G.instrumenter(p, METHODES_C);
      if (process.env.DIAG === '1') {
        /* diagnostic : origine de chaque mise en page (premieres cases de pile hors ExtJS) */
        await p.evaluate(() => {
          const C = Ext.layout.Context.prototype, run = C.run; window.__orig = {};
          C.run = function () {
            const pile = (new Error().stack || '').split('\n').filter((l) => !/Context\.run|C\.run|__orig|^Error/.test(l.trim()))
              .slice(0, 9).map((l) => l.trim().replace(/\(?https?:\/\/[^ )]*\/([^/?)]+)(\?[^:)]*)?(:\d+):\d+\)?/, '$1$3')).join(' < ');
            __orig[pile] = (__orig[pile] || 0) + 1;
            return run.apply(this, arguments);
          };
        });
      }
      await G.zero(p);
      await p.click(await G.selecteur(p, L.CHAMP_PRODUIT));
      await lireDelais(p);
      for (let i = 0; i < PRODUITS.length; i++) {
        enchaine.push(...await lireDelais(p));
        await p.keyboard.type(PRODUITS[i].cip, { delay: RYTHME });
        await p.waitForTimeout(400);
        /* premiere touche d'une nouvelle ligne (tapee PAUSE ms apres l'Entree de la quantite) : elle arrive pendant la
           reponse de l'ajout et attend la fin de sa tache ; mesuree a part (avant la correction des touches perdues, elle
           tombait dans la quantite en lecture seule et n'etait ni affichee ni mesuree) */
        const dLigne = await lireDelais(p);
        if (i > 0 && dLigne.length) { premieres.push(dLigne.shift()); }
        enchaine.push(...dLigne);
        const brut = await p.evaluate((c) => { const x = Ext.ComponentQuery.query(c)[0]; return x ? x.getRawValue() : null; }, L.CHAMP_PRODUIT);
        if (brut !== PRODUITS[i].cip) {
          /* touches perdues : notees, puis CIP retape pour continuer la vente */
          perdues.push({ ligne: i + 1, attendu: PRODUITS[i].cip, champ: brut, actif: await G.actif(p) });
          await p.click(await G.selecteur(p, L.CHAMP_PRODUIT));
          await p.keyboard.press('Control+A');
          await p.keyboard.type(PRODUITS[i].cip, { delay: RYTHME });
        }
        await p.waitForFunction((c) => { const x = Ext.ComponentQuery.query(c)[0]; return x && x.isExpanded && x.getStore().getCount() === 1
          && !x.getStore().isLoading(); }, L.CHAMP_PRODUIT, { timeout: 20000, polling: 30 }).catch(async (e) => {
          throw new Error('ligne ' + (i + 1) + ', liste du produit : ' + JSON.stringify(await p.evaluate((c) => { const x = Ext.ComponentQuery.query(c)[0];
            return { brut: x.getRawValue(), ouverte: x.isExpanded, n: x.getStore().getCount(), actif: document.activeElement && document.activeElement.id,
              champ: x.inputEl.id }; }, L.CHAMP_PRODUIT)) + ' ; ' + e.message.split('\n')[0]);
        });
        await p.waitForTimeout(150);
        await p.keyboard.press('Enter');
        await p.waitForFunction(() => { const a = document.activeElement; const c = Ext.ComponentQuery.query('doventemanager #contenu [xtype=fieldcontainer] #qtyField')[0];
          return c && c.inputEl && a === c.inputEl.dom; }, null, { timeout: 10000, polling: 20 });
        await p.waitForTimeout(PAUSE);
        await p.keyboard.press('Control+A');
        await p.keyboard.type(String(2 + (i % 3)), { delay: RYTHME });
        await p.waitForTimeout(PAUSE);
        await p.keyboard.press('Enter');
        L.noterVente(await L.venteCourante(p));
        await p.waitForTimeout(PAUSE);
      }
      await p.waitForTimeout(2000);
      enchaine.push(...await lireDelais(p));
      const rel = await G.releve(p);
      console.log('   C. appels ' + JSON.stringify(rel.appels) + ' ; mises en page ' + rel.runs + ' (' + rel.runsMs + ' ms), pire tache ' + rel.pire + ' ms');
      if (process.env.DIAG === '1') {
        const o = await p.evaluate(() => window.__orig);
        Object.entries(o).sort((x, y) => y[1] - x[1]).slice(0, 15).forEach(([k, v]) => console.log('   DIAG ' + v + ' x ' + k.slice(0, 400)));
      }
      const aj = rel.appels.apresAjout;
      /* retour de Codex (5e passe) : apresAjout doit avoir ete mesure a chaque ligne (une absence de mesure ne passe plus) */
      ok('C. une seule mise en page par ajout (apresAjout mesure a chaque ligne)', !!aj && aj.n >= PRODUITS.length && aj.pire <= 1, JSON.stringify(aj));
      const nLignes = await p.evaluate((g) => Ext.ComponentQuery.query(g)[0].getStore().getTotalCount(), L.GRILLE);
      ok('C. ' + PRODUITS.length + ' lignes ajoutees au clavier', nLignes === PRODUITS.length, nLignes);
    }
    const rP = resume(produit), rQ = resume(quantite), rC = resume(enchaine);
    console.log('   produit  ' + JSON.stringify(rP) + ' ' + JSON.stringify(produit));
    console.log('   quantite ' + JSON.stringify(rQ) + ' ' + JSON.stringify(quantite));
    ok('Toutes les touches mesurees (produit)', rP.n === REPETITIONS * nom.length, rP.n + ' / ' + REPETITIONS * nom.length);
    ok('Toutes les touches mesurees (quantite)', rQ.n === REPETITIONS * 8, rQ.n + ' / ' + REPETITIONS * 8);
    ok('Produit : mediane au plus ' + PLAFOND_MEDIANE + ' ms, 9e decile au plus ' + PLAFOND + ' ms (processeur ralenti ' + RALENTI + ' fois)',
      rP.mediane <= PLAFOND_MEDIANE && rP.d9 <= PLAFOND, JSON.stringify(rP));
    ok('Quantite : mediane au plus ' + PLAFOND_MEDIANE + ' ms, 9e decile au plus ' + PLAFOND + ' ms (processeur ralenti ' + RALENTI + ' fois)',
      rQ.mediane <= PLAFOND_MEDIANE && rQ.d9 <= PLAFOND, JSON.stringify(rQ));
    if (CAS_C) {
      console.log('   enchaine ' + JSON.stringify(rC) + ' ' + JSON.stringify(enchaine));
      /* touches perdues en debut de ligne : defaut anterieur au 01/12 (meme constat sur le code du 30/11), corrige le 12/12
         (curseur rendu au produit des l'envoi de l'ajout) ; bloquant, simple constat avec PERDUES_BLOQUANT=0 */
      if (process.env.PERDUES_BLOQUANT !== '0') {
        ok('C. Aucune touche perdue en debut de ligne (CIP tape ' + PAUSE + ' ms apres l\'Entree de la quantite)', perdues.length === 0, JSON.stringify(perdues));
      } else {
        console.log('   constat (defaut anterieur au 01/12, non bloquant) : ' + perdues.length + ' ligne(s) au debut de CIP perdu ' + JSON.stringify(perdues));
      }
      ok('C. Vente tapee d\'un trait : mediane au plus ' + PLAFOND_MEDIANE + ' ms, 9e decile au plus ' + PLAFOND + ' ms (processeur ralenti ' + RALENTI + ' fois)',
        rC.mediane <= PLAFOND_MEDIANE && rC.d9 <= PLAFOND, JSON.stringify(rC));
      /* touche qui suit un ajout (12 lignes, processeur ralenti 4 fois) : 30/11, boite modale, les touches frappees
         pendant l'ajout etaient perdues (158 caracteres arrives au lieu de 173), au plus 22 ms ; integration du 12/12 en
         « mieux » : 11 touches de plus de 50 ms, jusqu'a 138-245 ms ; corrige (reponse de l'ajout en une mise en page) :
         2 a 4 touches de 66 a 120 ms, celles qui tombent sur l'unique mise en page de la reponse */
      ok('C. Touches lentes : au plus ' + MAX_LENTES + ' au-dessus de 50 ms, aucune au-dessus de ' + PLAFOND_MAX + ' ms',
        rC.plus50 <= MAX_LENTES && rC.max <= PLAFOND_MAX, JSON.stringify(rC));
      /* premiere touche de chaque nouvelle ligne : au plus PLAFOND_PREMIERE ms (processeur ralenti 4 fois). Le 12/12 apres
         la correction : 149 a 337 ms (tache de la reponse, une seule mise en page) ; la regression du 02/12 (15 a 22 mises
         en page par ajout, 0,3 a 0,7 s sans ralenti) depasserait largement ce plafond */
      const rPr = resume(premieres);
      console.log('   premieres touches ' + JSON.stringify(rPr) + ' ' + JSON.stringify(premieres));
      ok('C. Premiere touche de chaque nouvelle ligne : au plus ' + PLAFOND_PREMIERE + ' ms (processeur ralenti ' + RALENTI + ' fois)',
        rPr.n === PRODUITS.length - 1 && rPr.max <= PLAFOND_PREMIERE, JSON.stringify(rPr));
    }
    ok('Aucune erreur JavaScript', erreurs.length === 0, erreurs.slice(0, 3).join(' | '));
    if (!CAS_C) { ok('Aucune vente ecrite (aucune ligne validee)', await L.venteCourante(p).then((id) => !id).catch(() => true)); }
  } catch (e) {
    ok('Deroulement sans exception', false, String(e && e.stack || e).slice(0, 600));
  } finally {
    if (sess) { await sess.b.close().catch(() => {}); }
    if (CAS_C) { await A.nettoyer(); }
    G.leverVerrous();
    A.bilan();
  }
})();
