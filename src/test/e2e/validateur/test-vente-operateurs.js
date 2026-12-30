/* VALIDATEUR DE PRODUCTION : VENTES AVEC OPERATEURS ET STATISTIQUES PAR OPERATEUR.
 *
 * Par le vrai chemin de l'ecran (compte de test = caissier connecte) :
 *  - trois ventes au comptant, chacune avec un vendeur different choisi dans la liste « Vendeur » de l'ecran de vente,
 *    montants differents, quantites > 1 (QD tapee dans la grille), une vente a deux lignes ;
 *  - chaque vente porte en base le bon vendeur (t_preenregistrement.lg_USER_VENDEUR_ID) et le bon caissier
 *    (lg_USER_CAISSIER_ID = compte connecte), le bon montant ; bilan : stock baisse de la quantite vendue, un mouvement
 *    de caisse et une recette par vente ;
 *  - statistiques par operateur : ANALYSE DE GESTION > « Activite des equipes », onglet « Analyses », periode du jour
 *    tapee dans le selecteur, Actualiser ; tableaux « Preventes par vendeur » (vente saisie par un vendeur et encaissee
 *    par un autre : encaissees, CA, lignes) et « Vitesse des caissieres » (preventes encaissees, CA) lus A L'ECRAN, et
 *    compares aux memes chiffres recalcules en SQL independamment (rapprochement ecran = base). La base est aussi
 *    comparee avant / apres : chaque vendeur gagne exactement sa vente, le caissier les trois.
 * Jeu d'essai retire a la fin (ventes du compte de test, stocks remis), meme en cas d'erreur.
 * Lancement : node src/test/e2e/validateur/test-vente-operateurs.js
 */
const L = require('../ligne-comptant/commun');
const K = require('../kit/vente-kit');
const { A, vues, q, ok } = L;

const ADMIN = A.ADMIN;
const FILTRE = " AND f.int_PRICE BETWEEN 1000 AND 9000 AND f.int_CIP REGEXP '^[0-9]{7}$'"
  + ' AND NOT EXISTS (SELECT 1 FROM t_promotion_product pp WHERE pp.lg_FAMILLE_ID = f.lg_FAMILLE_ID)'
  + ' AND (SELECT COUNT(*) FROM t_famille x WHERE x.int_CIP = f.int_CIP) = 1'
  + " AND COALESCE(f.is_scheduled, 0) = 0";
const produit = (rang) => A.produit(60 + rang, 50, FILTRE);
const JOUR = q('SELECT CURDATE()');
const JOUR_FR = JOUR.split('-').reverse().join('/');

/* chiffres par operateur recalcules en SQL (regles affichees par l'ecran : prevente = vendeur different du caissier,
   vente close non annulee, montant > 0, hors depot) */
const parVendeur = (id) => q(`SELECT CONCAT(COUNT(*), '|', IFNULL(SUM(p.int_PRICE), 0), '|', IFNULL(SUM((SELECT COUNT(*) FROM t_preenregistrement_detail d WHERE d.lg_PREENREGISTREMENT_ID = p.lg_PREENREGISTREMENT_ID)), 0))
  FROM t_preenregistrement p WHERE p.lg_USER_VENDEUR_ID = '${id}' AND p.lg_USER_CAISSIER_ID <> p.lg_USER_VENDEUR_ID AND p.str_STATUT = 'is_Closed' AND p.b_IS_CANCEL = 0
  AND p.int_PRICE > 0 AND p.lg_TYPE_VENTE_ID <> '5' AND p.dt_CREATED >= '${JOUR}' AND p.dt_CREATED < '${JOUR}' + INTERVAL 1 DAY`).split('|').map(Number);
const parCaissier = (id) => q(`SELECT CONCAT(COUNT(*), '|', IFNULL(SUM(p.int_PRICE), 0)) FROM t_preenregistrement p WHERE p.lg_USER_CAISSIER_ID = '${id}'
  AND p.lg_USER_VENDEUR_ID IS NOT NULL AND p.lg_USER_VENDEUR_ID <> p.lg_USER_CAISSIER_ID AND p.str_STATUT = 'is_Closed' AND p.b_IS_CANCEL = 0
  AND p.int_PRICE > 0 AND p.lg_TYPE_VENTE_ID <> '5' AND p.completion_date >= '${JOUR}' AND p.completion_date < '${JOUR}' + INTERVAL 1 DAY`).split('|').map(Number);
const nombre = (s) => Number(String(s).replace(/[^\d]/g, ''));

/* liste « Vendeur » de l'ecran : ouverte par sa fleche, element de rang donne clique ; rend { id, nom } */
async function choisirVendeur(p, rang) {
  const nom = await vues.choisir(p, 'doventemanager #user', rang);
  await p.waitForTimeout(600);
  const id = await p.evaluate(() => Ext.ComponentQuery.query('doventemanager #user')[0].getValue());
  return { id, nom };
}
/* elements de la liste « Vendeur » (ouverte une fois pour la charger) */
async function listeVendeurs(p) {
  await vues.choisir(p, 'doventemanager #user', 0);
  await p.waitForTimeout(600);
  return p.evaluate(() => Ext.ComponentQuery.query('doventemanager #user')[0].getStore().getRange().map((r, i) => ({ rang: i, id: r.get('lgUSERID'), nom: r.get('fullName') })));
}

(async () => {
  A.ouvrirCaisse();
  const P = [produit(0), produit(1), produit(2)];
  const CIP = P.map(L.cip);
  let b = null;
  try {
    ok('Jeu d\'essai : 3 produits distincts, stock 50, prix différents', new Set(P.map((x) => x.id)).size === 3 && new Set(P.map((x) => x.pu)).size === 3
      && P.every((x) => A.stock(x) === 50), P.map((x, i) => CIP[i] + ' à ' + x.pu).join(' ; '));
    const sess = await L.connecterEtOuvrirVente();
    b = sess.b;
    const p = sess.p;
    const vendeurs = (await listeVendeurs(p)).filter((u) => u.id && u.id !== ADMIN && !/^E2E/i.test(u.id));
    /* noms distincts : l'ecran des statistiques montre le nom */
    const retenus = [];
    for (const u of vendeurs) { if (retenus.length < 3 && !retenus.some((x) => x.nom === u.nom)) { retenus.push(u); } }
    ok('Liste « Vendeur » de l\'écran : au moins 3 vendeurs autres que le caissier connecté', retenus.length === 3,
      vendeurs.length + ' vendeurs ; retenus ' + retenus.map((u) => u.nom).join(', '));

    /* referentiel de la base AVANT les ventes */
    const avantV = retenus.map((u) => parVendeur(u.id));
    const avantC = parCaissier(ADMIN);

    /* ventes : [vendeur, [[produit, quantite], ...]] -> montants differents, quantites > 1, une vente a deux lignes */
    const plan = [[0, [[0, 2]]], [1, [[1, 3], [2, 2]]], [2, [[2, 4]]]];
    const faites = [];
    for (const [rv, lignes] of plan) {
      const u = retenus[rv];
      await L.nouvelleVente(p);
      const choisi = await choisirVendeur(p, u.rang);
      for (const [ip, qte] of lignes) {
        await L.taperArticle(p, CIP[ip]);
        const v = await L.venteCourante(p); L.noterVente(v);
        const det = await p.evaluate(([g, pid]) => { const r = Ext.ComponentQuery.query(g)[0].getStore().findRecord('lgFAMILLEID', pid, 0, false, true, true); return r ? r.get('lgPREENREGISTREMENTDETAILID') : null; }, [L.GRILLE, P[ip].id]);
        await K.taperQd(p, det, qte);
      }
      const v = await L.venteCourante(p);
      L.noterVente(v);
      const vendeurAvantCloture = await p.evaluate(() => Ext.ComponentQuery.query('doventemanager #user')[0].getValue());
      const cl = await K.terminerComptant(p);
      faites.push({ v, u, choisi, lignes, montant: lignes.reduce((s, [ip, qte]) => s + P[ip].pu * qte, 0), cloture: cl, vendeurAvantCloture });
    }

    /* chaque vente : bon vendeur, bon caissier, bon montant, close */
    for (const f of faites) {
      const r = q(`SELECT CONCAT_WS('|', str_STATUT, IFNULL(lg_USER_VENDEUR_ID, 'NULL'), IFNULL(lg_USER_CAISSIER_ID, 'NULL'), int_PRICE, lg_USER_ID) FROM t_preenregistrement WHERE lg_PREENREGISTREMENT_ID = '${f.v}'`).split('|');
      ok(`Vente de ${f.u.nom} (${f.lignes.map(([ip, qte]) => qte + ' × ' + P[ip].pu).join(' + ')}) : close, vendeur = celui choisi dans la liste, caissier = compte connecté, montant = ${f.montant}`,
        r[0] === 'is_Closed' && r[1] === f.u.id && f.choisi.id === f.u.id && r[2] === ADMIN && Number(r[3]) === f.montant,
        `statut ${r[0]} ; vendeur ${r[1]} (choisi « ${f.choisi.nom} » ${f.choisi.id}, à la clôture ${f.vendeurAvantCloture}) ; caissier ${r[2]} ; montant ${r[3]} ; créée par ${r[4]} ; clôture ${f.cloture.success ? 'succès' : JSON.stringify(f.cloture).slice(0, 120)}`);
    }
    /* bilan : stock et traces de chaque vente */
    const vendus = [0, 0, 0];
    faites.forEach((f) => f.lignes.forEach(([ip, qte]) => { vendus[ip] += qte; }));
    const stocks = P.map((x) => A.stock(x));
    const tracesVentes = faites.map((f) => q(`SELECT CONCAT((SELECT COUNT(*) FROM mvttransaction WHERE pkey = '${f.v}' OR vente_id = '${f.v}'), '/', (SELECT COUNT(*) FROM t_recettes WHERE str_REF_FACTURE = '${f.v}'), '/',
      (SELECT COUNT(*) FROM hmvtproduit WHERE lg_PREENREGISTREMENT_DETAIL_ID IN (SELECT lg_PREENREGISTREMENT_DETAIL_ID FROM t_preenregistrement_detail WHERE lg_PREENREGISTREMENT_ID = '${f.v}')))`));
    ok('Bilan : stock de chaque produit = 50 − quantité vendue ; par vente : 1 mouvement de caisse, 1 recette, 1 mouvement de stock par ligne',
      stocks.every((s, i) => s === 50 - vendus[i]) && tracesVentes.every((t, i) => t === '1/1/' + faites[i].lignes.length),
      `stocks ${stocks.join(',')} (vendu ${vendus.join(',')}) ; caisse/recette/mvt stock ${tracesVentes.join(' ; ')}`);

    /* base apres : chaque vendeur gagne exactement sa vente, le caissier les trois */
    const apresV = retenus.map((u) => parVendeur(u.id));
    const apresC = parCaissier(ADMIN);
    const total = faites.reduce((s, f) => s + f.montant, 0);
    ok('Base avant / après, par opérateur : chaque vendeur +1 vente encaissée et +son montant ; le caissier +3 ventes et +le total',
      faites.every((f, i) => apresV[i][0] - avantV[i][0] === 1 && apresV[i][1] - avantV[i][1] === f.montant && apresV[i][2] - avantV[i][2] === f.lignes.length)
      && apresC[0] - avantC[0] === 3 && apresC[1] - avantC[1] === total,
      retenus.map((u, i) => `${u.nom} ${avantV[i].join('/')} → ${apresV[i].join('/')}`).join(' ; ') + ` ; caissier ${avantC.join('/')} → ${apresC.join('/')}`);

    /* ecran des statistiques par operateur */
    await vues.ouvrirMenu(p, 'ANALYSE DE GESTION', 'Activité des équipes');
    await p.waitForFunction(() => Ext.ComponentQuery.query('activiteequipes').some((c) => c.isVisible(true)), null, { timeout: 60000 });
    await p.waitForTimeout(1500);
    await vues.saisir(p, 'activiteequipes #aeDebut', JOUR_FR);
    await vues.saisir(p, 'activiteequipes #aeFin', JOUR_FR);
    await vues.cliquer(p, 'activiteequipes button[itemId=ae-analyses]');
    await p.waitForTimeout(1500);
    const [rep] = await Promise.all([p.waitForResponse((r) => /activite-equipes\/analyses/.test(r.url()), { timeout: 180000 }), vues.cliquer(p, 'activiteequipes #aeActualiser')]);
    const periode = new URL(rep.url()).searchParams;
    await p.waitForFunction(() => { const a = Ext.ComponentQuery.query('activiteequipes')[0].analyses;
      return a.rendered && !(a.loadMask && a.loadMask.isVisible()) && document.querySelectorAll('.ae-tuile').length > 0; }, null, { timeout: 180000 });
    await p.waitForTimeout(2000);
    const ecran = await p.evaluate(() => {
      const lire = (sel) => { const t = document.querySelector(sel); return t ? Array.from(t.tBodies[0].rows).map((tr) => ({ id: tr.getAttribute('data-id'), c: Array.from(tr.children).map((x) => x.innerText.trim()) })) : null; };
      return { preventes: lire('table.ae-prev'), caissieres: lire('table.ae-caiss') };
    });
    ok('Écran « Activité des équipes » > Analyses, période du jour : tableaux « Préventes par vendeur » et « Vitesse des caissières » affichés',
      !!ecran.preventes && !!ecran.caissieres && periode.get('debut') === JOUR && periode.get('fin') === JOUR,
      `période demandée ${periode.get('debut')} → ${periode.get('fin')} ; lignes ${ecran.preventes ? ecran.preventes.length : 'absent'} / ${ecran.caissieres ? ecran.caissieres.length : 'absent'}`);
    /* le tableau n'affiche que les 15 premiers vendeurs (journee reelle chargee) : au-dela, la reponse recue par l'ecran fait foi */
    const corps = await rep.json(), recues = (corps.data || corps).preventes || [];
    /* colonnes : # | Vendeur | Encaissees | CA | Lignes | ... ; Caissiere | Preventes encaissees | Mesurees | Temps moyen | Temps median | CA */
    for (let i = 0; i < retenus.length; i++) {
      const u = retenus[i];
      const l = (ecran.preventes || []).find((x) => x.id === u.id);
      const vu = l ? [nombre(l.c[2]), nombre(l.c[3]), nombre(l.c[4])] : null;
      const rang = recues.findIndex((x) => x.id === u.id), recu = rang < 0 ? null : [recues[rang].encaissees, recues[rang].chiffreAffaires, recues[rang].lignes].map(Number);
      ok(`Rapprochement « Préventes par vendeur » de ${u.nom} : écran (encaissées, CA, lignes) = base recalculée en SQL`,
        !!recu && recu.join('/') === apresV[i].join('/') && (rang < 15 ? !!vu && vu.join('/') === apresV[i].join('/') : !vu && ecran.preventes.length === 15),
        `écran ${vu ? vu.join('/') : 'au-delà des 15 premiers'} ; reçu ${recu ? recu.join('/') + ' (rang ' + (rang + 1) + ')' : 'absent'} ; base ${apresV[i].join('/')}`);
    }
    const lc = (ecran.caissieres || []).find((x) => x.id === ADMIN);
    const vc = lc ? [nombre(lc.c[1]), nombre(lc.c[5])] : null;
    ok('Rapprochement « Vitesse des caissières » du caissier connecté : écran (préventes encaissées, CA) = base recalculée en SQL',
      !!vc && vc.join('/') === apresC.join('/'), `écran ${vc ? vc.join('/') : 'ligne absente'} ; base ${apresC.join('/')}`);
  } catch (e) {
    ok('Parcours sans exception', false, String(e.stack || e).split('\n').slice(0, 3).join(' '));
  } finally {
    if (b) { await b.close().catch(() => {}); }
    A.nettoyer();
  }
  const log = console.log; let ligne = '';
  console.log = (s) => { ligne = String(s); };
  const ko = A.bilan();
  console.log = log;
  const m = ligne.match(/(\d+)\/(\d+)/);
  console.log('\n' + (m ? m[1] + '/' + m[2] : '?') + (ko ? ' ECHEC' : ' OK'));
  process.exit(ko ? 1 : 0);
})();
