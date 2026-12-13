/* GELS DU 11/12, POINT 1 : DEUX ENTREE SUR LA QUANTITE (analyse du 12/12, § 3.1 type A et § 5 defaut 1).
 *
 * Constat (sonde de moaye) : la caissiere valide la quantite par Entree, puis appuie une seconde fois. Le premier ajout a
 * deja vide le champ produit ; la seconde Entree ne trouve plus d'article et onQtySpecialKey appelle recoverVenteView,
 * qui detruit et recree tout l'ecran de vente puis relit la vente : 1,1 a 1,5 s de gel, 53 fois par jour.
 * Attendu : cette Entree est ignoree, le curseur revient dans « Produit », sans reconstruction ni relecture ; la
 * reconstruction reste pour un composant reellement detruit.
 *
 * Vrai chemin de l'ecran (clavier) : CIP tape dans « Produit », liste a un resultat, Entree, quantite tapee, Entree.
 *  A. seconde Entree des que le premier ajout est revenu (produit vide, curseur encore dans la quantite) : aucune
 *     reconstruction, aucune relecture de la vente, pas plus de mises en page qu'un ajout simple (reference mesuree dans
 *     la meme vente), curseur dans « Produit », ligne unique a la bonne quantite ;
 *  B. quantite 3 sur un autre produit, seconde Entree 60 ms apres la premiere (requete en cours) : une seule ligne, a la
 *     quantite 3, rien en double ;
 *  C. clic dans la quantite (produit vide) puis Entree : meme traitement que A ;
 *  C2. liste deroulante du produit seule detruite : la reconstruction a toujours lieu (retour de Codex) ;
 *  D. composant reellement detruit (champ produit detruit, panne simulee) : la reconstruction a toujours lieu, les
 *     lignes de la vente sont relues et l'ajout suivant fonctionne (aucune regression du chemin de secours) ;
 *  E. panne injectee : Ext.resumeLayouts leve une exception a la sortie de la reponse d'un ajout ; l'article suivant
 *     s'ajoute aussitot (file des scans non bloquee).
 * Rapprochement : grille = lignes en base (produit, quantite), ligne par ligne. Bilan : aucune ligne de plus que les
 * saisies, vente non cloturee (aucun mouvement de stock, aucun reglement), jeu d'essai retire.
 *
 * Lancement seul, par exemple :
 *   DB_TEST=laborex_audit E2E_BASE_LIBRE=1 BASE=http://localhost:15090/prestige E2E_DOMAINE=domain8 [NAV=chromium]
 *   [E2E_SOURCES=<webapp de la branche>] node src/test/e2e/gels-vente/test-double-entree-quantite-1212.js
 */
const G = require('./commun-gels');
G.verrouiller('double Entree quantite');
const { A, L } = G;
const { ok, q } = A;

const METHODES = ['recoverVenteView', 'loadVenteData', 'loadClientAssurance', 'apresAjout', 'onQtySpecialKey'];
const nb = (r, m) => (r.appels[m] ? r.appels[m].n : 0);
const lignesBase = (id) => q(`SELECT IFNULL(GROUP_CONCAT(CONCAT(f.int_CIP, ':', d.int_QUANTITY) ORDER BY d.dt_CREATED, d.lg_PREENREGISTREMENT_DETAIL_ID), '')`
  + ` FROM t_preenregistrement_detail d JOIN t_famille f ON f.lg_FAMILLE_ID = d.lg_FAMILLE_ID WHERE d.lg_PREENREGISTREMENT_ID = '${id}'`);
const trier = (s) => s.split(',').filter(Boolean).sort().join(',');

async function taperQte(p, qte) {
  await p.keyboard.press('Control+A');
  await p.keyboard.type(String(qte), { delay: 30 });
}
/* attend la grille changee ; vrai si le produit est vide et le curseur encore dans la quantite (fenetre de moaye) */
async function attendreAjout(p, avant) {
  await p.waitForFunction(([g, a]) => { const x = Ext.ComponentQuery.query(g)[0]; return x && x.getStore().getRange()
    .map((y) => y.get('intCIP') + ':' + y.get('intQUANTITY')).join(',') !== a; }, [L.GRILLE, avant], { timeout: 60000, polling: 5 });
}

(async () => {
  let sess = null;
  try {
    A.ouvrirCaisse();
    const P = [0, 1, 2, 3, 4].map((i) => L.produitSimple(60 + i));
    const cips = P.map((x) => L.cip(x));
    ok('Precondition : cinq produits distincts a CIP unique', new Set(P.map((x) => x.id)).size === 5 && cips.every(Boolean), cips.join(','));

    sess = await G.connecter();
    const { p } = sess;
    await L.nouvelleVente(p);
    await G.instrumenter(p, METHODES);
    await G.journalQte(p);

    /* reference : un ajout simple (une Entree), compteurs du geste jusqu'a l'ecran au repos */
    await G.choisirProduit(p, cips[3]);
    await taperQte(p, 1);
    await G.zero(p);
    let avant = await G.empreinte(p);
    await p.keyboard.press('Enter');
    await attendreAjout(p, avant);
    await p.waitForTimeout(2500);
    const ref = await G.releve(p);
    await G.lireJournalQte(p);
    await G.lireJournalProduit(p);
    const venteId = await L.venteCourante(p); L.noterVente(venteId);
    console.log('   reference (ajout simple) : ' + JSON.stringify(ref));

    /* A. seconde Entree des que le premier ajout est revenu */
    await G.choisirProduit(p, cips[0]);
    await taperQte(p, 2);
    await G.zero(p);
    await G.lireJournalQte(p); await G.lireJournalProduit(p); /* Entree du choix de l'article : hors du cas */
    avant = await G.empreinte(p);
    /* seconde Entree des que la reponse de l'ajout est recue par le navigateur : la touche arrive pendant la tache qui
       traite la reponse et passe juste apres elle, avant le retour du curseur au produit (100 ms). Attendre la grille
       changee pour taper ratait souvent cette fenetre depuis que la reponse est jouee en une seule mise en page (tache
       plus longue d'une quinzaine de ms ; une Entree plus tardive va au produit vide, puis au net : voulu depuis le 02/12) */
    const reponseA = p.waitForEvent('requestfinished', { predicate: (r) => /\/vente\/add\//.test(r.url()), timeout: 60000 });
    await p.keyboard.press('Enter');
    await reponseA;
    await p.keyboard.press('Enter');
    await attendreAjout(p, avant);
    await p.waitForTimeout(2500);
    const rA = await G.releve(p);
    const jA = await G.lireJournalQte(p);
    const jPA = await G.lireJournalProduit(p);
    console.log('   A. quantite ' + JSON.stringify(jA) + ' produit ' + JSON.stringify(jPA) + ' ' + JSON.stringify(rA));
    /* depuis la correction des touches perdues, le curseur passe au produit des l'envoi : la seconde Entree y tombe (et
       n'est plus recue par la quantite) ; avant, la quantite la recevait avec le produit deja vide. Dans les deux cas :
       ignoree, sans net demande */
    const netA = await p.evaluate(() => { const c = testextjs.app.getController('VenteCtr'); return c.netDemandeA ? Date.now() - c.netDemandeA : null; });
    ok('A. seconde Entree ignoree (fenetre de moaye) : ni seconde quantite, ni net demande', jA.length >= 1 && !jA[0].produitVide
      && (jA.length === 1 || (jA.length === 2 && jA[1].produitVide)) && netA === null, JSON.stringify(jA) + ' net ' + netA);
    /* retour de Codex (5e passe) : la seconde Entree a bien ete jouee, recue soit par la quantite (ancien chemin), soit par
       « Produit » ; deux Entree en tout, pas une seule (sinon le cas n'exerce pas le filtre) */
    ok('A. les deux Entree sont recues (quantite puis quantite ou « Produit »)', jA.length + jPA.length === 2 && jA[0] && (jA.length === 2 || jPA[0].t >= jA[0].t),
      'quantite ' + JSON.stringify(jA) + ' produit ' + JSON.stringify(jPA));
    ok('A. aucune reconstruction de l\'ecran ni relecture de la vente', nb(rA, 'recoverVenteView') === 0 && nb(rA, 'loadVenteData') === 0
      && nb(rA, 'loadClientAssurance') === 0, JSON.stringify(rA.appels));
    ok('A. pas plus de mises en page qu\'un ajout simple (+3)', rA.runs <= ref.runs + 3, 'double ' + rA.runs + ' / simple ' + ref.runs);
    ok('A. curseur dans « Produit » apres la seconde Entree', await G.actif(p) === 'produit', await G.actif(p));
    let ecran = await G.empreinte(p);
    ok('A. une ligne a la quantite 2, rien en double', trier(ecran) === trier(cips[3] + ':1,' + cips[0] + ':2'), ecran);

    /* B. seconde Entree 60 ms apres la premiere, requete en cours */
    await G.choisirProduit(p, cips[1]);
    await taperQte(p, 3);
    await G.zero(p);
    avant = await G.empreinte(p);
    await p.keyboard.press('Enter');
    await p.waitForTimeout(60);
    await p.keyboard.press('Enter');
    await attendreAjout(p, avant);
    await p.waitForTimeout(2500);
    const rB = await G.releve(p);
    console.log('   B. ' + JSON.stringify(rB));
    ok('B. aucune reconstruction de l\'ecran', nb(rB, 'recoverVenteView') === 0 && nb(rB, 'loadVenteData') === 0, JSON.stringify(rB.appels));
    ecran = await G.empreinte(p);
    ok('B. une seule ligne a la quantite 3', trier(ecran) === trier(cips[3] + ':1,' + cips[0] + ':2,' + cips[1] + ':3'), ecran);

    /* C. clic dans la quantite, produit vide, Entree */
    await p.click(await G.selecteur(p, G.CHAMP_QTE));
    await G.zero(p);
    await p.keyboard.press('Enter');
    await p.waitForTimeout(2000);
    const rC = await G.releve(p);
    const jC = await G.lireJournalQte(p);
    const etatC = await p.evaluate(() => { const c = testextjs.app.getController('VenteCtr'); const q = c.getVnoqtyField();
      return { qte: q && q.getValue(), lectureSeule: q && q.readOnly, netDemandeIlYa: c.netDemandeA ? Date.now() - c.netDemandeA : null,
        ajoutEnCours: !!c.ajoutEnCours, creation: !!c.creationVenteEnCours, groupe: c._miseEnPageGroupee || 0 }; });
    console.log('   C. ' + JSON.stringify(rC) + ' journal ' + JSON.stringify(jC) + ' etat ' + JSON.stringify(etatC));
    ok('C. Entree dans la quantite sans produit : ni reconstruction ni relecture, au plus une mise en page', nb(rC, 'recoverVenteView') === 0
      && nb(rC, 'loadVenteData') === 0 && rC.runs <= 1, JSON.stringify(rC));
    ok('C. curseur dans « Produit »', await G.actif(p) === 'produit', await G.actif(p) + ' ' + JSON.stringify({ journal: jC, etat: etatC }));
    ok('C. aucune ligne ajoutee', trier(await G.empreinte(p)) === trier(ecran), await G.empreinte(p));

    /* C2. (retour de Codex) liste deroulante du produit seule detruite, champ produit vide : le chemin de secours
       reconstruit l'ecran, comme avant (ExtJS reutiliserait la liste detruite a l'ouverture suivante) */
    await p.evaluate(() => { const c = testextjs.app.getController('VenteCtr').getVnoproduitCombo(); c.getPicker().destroy(); });
    await p.click(await G.selecteur(p, G.CHAMP_QTE));
    await G.zero(p);
    await p.keyboard.press('Enter');
    await p.waitForFunction((g) => { const x = Ext.ComponentQuery.query(g)[0]; return x && x.getStore().getCount() === 3 && !x.getStore().isLoading(); },
      L.GRILLE, { timeout: 30000, polling: 50 }).catch(() => {});
    await p.waitForTimeout(2000);
    const rC2 = await G.releve(p);
    console.log('   C2. ' + JSON.stringify(rC2.appels));
    ok('C2. liste du produit detruite : l\'ecran est reconstruit une fois', nb(rC2, 'recoverVenteView') === 1, JSON.stringify(rC2.appels));
    ok('C2. lignes intactes apres la reconstruction', trier(await G.empreinte(p)) === trier(ecran), await G.empreinte(p));

    /* D. composant reellement detruit : le chemin de secours reconstruit toujours */
    await p.evaluate(() => testextjs.app.getController('VenteCtr').getVnoproduitCombo().destroy());
    await p.click(await G.selecteur(p, G.CHAMP_QTE));
    await G.zero(p);
    await p.keyboard.press('Enter');
    await p.waitForFunction((g) => { const x = Ext.ComponentQuery.query(g)[0]; return x && x.getStore().getCount() === 3 && !x.getStore().isLoading(); },
      L.GRILLE, { timeout: 30000, polling: 50 }).catch(() => {});
    await p.waitForTimeout(2000);
    const rD = await G.releve(p);
    console.log('   D. ' + JSON.stringify(rD.appels));
    ok('D. champ produit detruit : l\'ecran est reconstruit une fois et la vente relue', nb(rD, 'recoverVenteView') === 1, JSON.stringify(rD.appels));
    ecran = await G.empreinte(p);
    ok('D. lignes relues apres la reconstruction', trier(ecran) === trier(cips[3] + ':1,' + cips[0] + ':2,' + cips[1] + ':3'), ecran);
    await G.instrumenter(p, METHODES);
    await G.choisirProduit(p, cips[2]);
    await taperQte(p, 1);
    avant = await G.empreinte(p);
    await p.keyboard.press('Enter');
    await attendreAjout(p, avant);
    await p.waitForTimeout(1500);
    ecran = await G.empreinte(p);
    ok('D. ajout suivant possible apres la reconstruction', trier(ecran) === trier(cips[3] + ':1,' + cips[0] + ':2,' + cips[1] + ':3,' + cips[2] + ':1'), ecran);

    /* E. (retour de Codex, 4e passe) panne pendant la reponse d'un ajout : Ext.resumeLayouts leve une exception une fois,
       a la sortie de la mise en page groupee de la reponse (suite de l'ajout en attente). La file des scans ne doit pas
       rester bloquee : l'article suivant s'ajoute aussitot (sans la correction : bloque jusqu'au secours de 60 s) */
    await p.evaluate(() => {
      const c = testextjs.app.getController('VenteCtr'), orig = Ext.resumeLayouts;
      window.__panneResume = 1;
      Ext.resumeLayouts = function () {
        const r = orig.apply(this, arguments);
        if (window.__panneResume && !c._miseEnPageGroupee && c._apresGroupe && c._apresGroupe.length) {
          window.__panneResume = 0; Ext.resumeLayouts = orig; throw new Error('ZZPANNE resumeLayouts injectee par le test');
        }
        return r;
      };
    });
    await G.choisirProduit(p, cips[4]);
    await taperQte(p, 1);
    avant = await G.empreinte(p);
    await p.keyboard.press('Enter');
    await attendreAjout(p, avant);
    await p.waitForTimeout(800);
    const panne = await p.evaluate(() => window.__panneResume === 0);
    ok('E. Precondition : panne injectee pendant la reponse de l\'ajout', panne, String(panne));
    const etatE = await p.evaluate((cp) => { const c = testextjs.app.getController('VenteCtr'), x = Ext.ComponentQuery.query(cp)[0];
      return { ajoutEnCours: !!c.ajoutEnCours, creation: !!c.creationVenteEnCours, groupe: c._miseEnPageGroupee,
        suites: (c._apresGroupe || []).length, suspendus: Ext.AbstractComponent.layoutSuspendCount,
        produitLecture: x && x.readOnly, produitInactif: x && x.disabled, attente: x && x.hasCls && x.hasCls('vp-attente'),
        ajoutsEnAttente: (c.ajoutsEnAttente || []).length }; }, L.CHAMP_PRODUIT);
    console.log('   etat apres la panne : ' + JSON.stringify(etatE) + ' ; lignes ' + await G.empreinte(p));
    await G.choisirProduit(p, cips[2]);
    await taperQte(p, 1);
    avant = await G.empreinte(p);
    const t0E = Date.now();
    await p.keyboard.press('Enter');
    const ajouteE = await p.waitForFunction(([g, c]) => { const x = Ext.ComponentQuery.query(g)[0]; return x && x.getStore().getRange()
      .some((y) => y.get('intCIP') === c && Number(y.get('intQUANTITY')) === 2); }, [L.GRILLE, cips[2]], { timeout: 10000, polling: 20 }).then(() => true, () => false);
    ok('E. apres la panne, l\'article suivant s\'ajoute en moins de 10 s (file des scans non bloquee)', ajouteE, (Date.now() - t0E) + ' ms');
    await p.waitForTimeout(1500);
    ecran = await G.empreinte(p);
    ok('E. lignes attendues, rien en double', trier(ecran) === trier(cips[3] + ':1,' + cips[0] + ':2,' + cips[1] + ':3,' + cips[2] + ':2,' + cips[4] + ':1'), ecran);

    /* F. (retour de Codex, 5e passe, point 4) ajout lent (reponse retardee de 1,5 s) : la caissiere enchaine l'article
       suivant au clavier pendant l'attente, CIP, Entree, quantite 3, Entree. Articles deja dans la vente (leur quantite s'ajoute, comme au cas E) :
       aucun chiffre perdu, aucune quantite remplacee par 1 */
    await p.route(/\/vente\/add\//, async (r) => { await new Promise((ok2) => setTimeout(ok2, 1500)); await r.continue(); });
    await G.choisirProduit(p, cips[3]);
    await taperQte(p, 2);
    avant = await G.empreinte(p);
    await p.keyboard.press('Enter');
    await p.waitForTimeout(250);
    await p.keyboard.type(cips[4], { delay: 60 });
    const etatF0 = await p.evaluate((cp) => { const c = testextjs.app.getController('VenteCtr'), x = Ext.ComponentQuery.query(cp)[0];
      return { produit: x && x.getRawValue(), ajoutEnCours: !!c.ajoutEnCours || !!c.creationVenteEnCours }; }, L.CHAMP_PRODUIT);
    const listeF = await p.waitForFunction((c) => { const x = Ext.ComponentQuery.query(c)[0]; return x && x.isExpanded && x.getStore().getCount() === 1
      && !x.getStore().isLoading(); }, L.CHAMP_PRODUIT, { timeout: 15000, polling: 30 }).then(() => true, () => false);
    await p.waitForTimeout(150);
    await p.keyboard.press('Enter');
    await p.waitForTimeout(200);
    const etatF1 = await p.evaluate(() => { const c = testextjs.app.getController('VenteCtr'), q = c.getVnoqtyField();
      return { actif: document.activeElement && document.activeElement.id, qteLectureSeule: q && q.readOnly, ajoutEnCours: !!c.ajoutEnCours || !!c.creationVenteEnCours }; });
    await taperQte(p, 3);
    await p.waitForTimeout(150);
    await p.keyboard.press('Enter');
    const deuxF = await p.waitForFunction(([g, c3, c4]) => { const x = Ext.ComponentQuery.query(g)[0]; const t = x ? x.getStore().getRange() : [];
      const qte = (c) => Number((t.find((y) => y.get('intCIP') === c) || { get: () => 0 }).get('intQUANTITY'));
      return qte(c3) >= 3 && qte(c4) >= 2; }, [L.GRILLE, cips[3], cips[4]], { timeout: 20000, polling: 30 }).then(() => true, () => false);
    await p.waitForTimeout(2500);
    await p.unroute(/\/vente\/add\//);
    ecran = await G.empreinte(p);
    console.log('   F. ' + JSON.stringify({ etatF0, listeF, etatF1, deuxF }) + ' ; lignes ' + ecran);
    ok('F. Precondition : le CIP suivant est tape pendant l\'ajout lent', etatF0.ajoutEnCours === true, JSON.stringify(etatF0));
    ok('F. ajout lent : CIP suivant tape pendant l\'attente garde en entier (' + cips[4] + ')', etatF0.produit === cips[4] && listeF, JSON.stringify(etatF0));
    ok('F. ajout lent : quantites ajoutees en entier (+2 et +3), rien en double', trier(ecran) === trier(cips[3] + ':3,' + cips[0] + ':2,' + cips[1] + ':3,'
      + cips[2] + ':2,' + cips[4] + ':4'), ecran);

    /* rapprochement ecran = base, ligne par ligne ; bilan */
    const base = lignesBase(venteId);
    ok('Rapprochement : lignes de la grille = lignes en base (CIP, quantite)', trier(base) === trier(ecran), 'base ' + base + ' ; ecran ' + ecran);
    ok('Bilan : une seule vente, non cloturee, aucun reglement ni mouvement de stock',
      q(`SELECT CONCAT(str_STATUT, '|', (SELECT COUNT(*) FROM vente_reglement WHERE vente_id = '${venteId}'), '|', (SELECT COUNT(*) FROM mvttransaction WHERE pkey = '${venteId}'))`
        + ` FROM t_preenregistrement WHERE lg_PREENREGISTREMENT_ID = '${venteId}'`) === 'is_Process|0|0', venteId);
    const erreursJs = sess.erreurs.filter((e) => !/ZZPANNE/.test(e));
    ok('Aucune erreur JavaScript (hors panne injectee)', erreursJs.length === 0, erreursJs.join(' | '));
  } catch (err) {
    ok('Deroule sans exception', false, err.stack);
  } finally {
    if (sess) { await sess.b.close().catch(() => {}); }
    A.nettoyer();
    G.leverVerrous();
    process.exit(A.bilan() ? 1 : 0);
  }
})();
