/* PLAN DU 14/12, POINT 9 : ROBUSTESSE DES TACHES INTERNES (retour Codex du 15/12).
 *
 * La vente ne doit jamais etre bloquee par une tache, et une tache ne doit venir que d'une vente reellement validee.
 * Par l'ecran de vente, compte admin, sur la copie de travail :
 *  A. cloture qui echoue apres la mise a jour du stock (echec provoque en base sur cette seule vente, comme une
 *     erreur de validation tardive), puis prix corrige et nouvelle cloture de la meme vente : une seule tache, au prix
 *     de la cloture reussie (l'ancien code gardait la tache de la tentative echouee, a l'ancien prix) ;
 *  B. table des taches verrouillee par une autre connexion pendant la cloture : la vente se valide sans attendre
 *     (l'ancien code attendait la liberation du verrou), la tache arrive ensuite ;
 *  C. tache en attente depuis 45 jours : visible a l'ouverture du menu (vue par defaut) et comptee dans la pastille.
 * Tout ce que le test cree est retire (ventes, taches, traces de prix, declencheur).
 */
const A = require('../audits/commun');
const L = require('../ligne-comptant/commun');
const vues = require('../outils/vues');
const ENV_E2E = require('../outils/poste');
const T = require('./commun-taches');
const { ok, q, exec } = A;

const DECLENCHEUR = 'zze2e_tache_echec_cloture';

(async () => {
  const PX = L.produitSimple(332);
  const ficheAvant = q(`SELECT CONCAT_WS('|', int_PRICE, IFNULL(int_TAUX_MARQUE, '')) FROM t_famille WHERE lg_FAMILLE_ID = '${PX.id}'`);
  const prix = Number(ficheAvant.split('|')[0]);
  const ventes = [];
  let sess, verrou = null;
  try {
    ok('Précondition : table t_tache_interne présente (migration du point 9)', T.TABLE_OK());
    A.parametre('KEY_IMPRIMER_TICKET_CAISSE', '0');
    A.parametre('KEY_DELAI_TACHE_INTERNE_MIN', '120');
    A.ouvrirCaisse();
    sess = await A.connecter();
    const { p, api } = sess;
    const dialogues = [];
    p.on('dialog', (d) => { dialogues.push(d.message()); d.dismiss().catch(() => {}); });
    await p.context().route(/\/api\/v1\/vente\/ticket\//, (r) => r.fulfill({ status: 200, contentType: 'application/json', body: '{"success":true}' }));
    await p.waitForFunction(() => { const n = Ext.ComponentQuery.query('navigation')[0]; return n && n.getStore().getRootNode().childNodes.length > 0 && !n.getStore().isLoading(); }, null, { timeout: 120000 });

    /* A. echec de cloture puis reprise */
    await L.nouvelleVente(p);
    await T.taperArticle(p, L.cip(PX));
    const v1 = await L.venteCourante(p);
    L.noterVente(v1); ventes.push(v1);
    await T.prixUnitaire(p, L.cip(PX), prix + 5);
    /* echec tardif : la date de fin de la vente est posee apres la mise a jour du stock ; son ecriture est refusee */
    exec(`DROP TRIGGER IF EXISTS ${DECLENCHEUR}`);
    /* corps sur plusieurs instructions : delimiteur change, par l'entree du client */
    const creation = require('child_process').spawnSync('mariadb', [...ENV_E2E.MARIADB, '--default-character-set=utf8mb4', ENV_E2E.BASE], {
      encoding: 'utf8',
      input: `DELIMITER //\nCREATE TRIGGER ${DECLENCHEUR} BEFORE UPDATE ON t_preenregistrement FOR EACH ROW BEGIN `
        + `IF NEW.lg_PREENREGISTREMENT_ID = '${v1}' AND NOT (NEW.completion_date <=> OLD.completion_date) THEN `
        + `SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'ZZE2E echec simule de la cloture'; END IF; END//\nDELIMITER ;\n` });
    ok('A. Préparation : échec tardif posé sur cette seule vente', creation.status === 0
      && q(`SELECT COUNT(*) FROM information_schema.TRIGGERS WHERE TRIGGER_NAME = '${DECLENCHEUR}'`) === '1', creation.stderr);
    const echec = await T.cloturer(p);
    exec(`DROP TRIGGER IF EXISTS ${DECLENCHEUR}`);
    const statutEchec = q(`SELECT str_STATUT FROM t_preenregistrement WHERE lg_PREENREGISTREMENT_ID = '${v1}'`);
    await p.waitForTimeout(3000);
    const apresEchec = T.taches(v1);
    ok('A. Clôture en échec (erreur tardive) : la vente reste ouverte', echec.success !== true && statutEchec !== 'is_Closed', JSON.stringify({ s: echec.success, msg: echec.msg, statutEchec }));
    ok('A. Clôture en échec : aucune tâche enregistrée', apresEchec.length === 0, apresEchec.join(' ; '));
    /* la caissiere corrige le prix et valide de nouveau la meme vente */
    await T.prixUnitaire(p, L.cip(PX), prix + 10);
    const reprise = await T.cloturer(p);
    const t1 = await T.attendreTaches(p, v1, 1);
    await p.waitForTimeout(2000);
    const t1b = T.taches(v1);
    ok('A. Nouvelle clôture réussie : une seule tâche, au prix de la vente validée',
      reprise.success === true && t1b.length === 1 && t1b[0].startsWith(`PRIX_MODIFIE|${PX.id}|1|${prix}|${prix + 10}|`),
      JSON.stringify({ s: reprise.success, msg: reprise.msg, taches: t1b, premiere: t1 }));

    /* B. table des taches verrouillee par une autre connexion pendant la cloture */
    exec(`UPDATE t_famille SET int_PRICE = ${prix} WHERE lg_FAMILLE_ID = '${PX.id}'`);
    await L.nouvelleVente(p);
    await T.taperArticle(p, L.cip(PX));
    const v2 = await L.venteCourante(p);
    L.noterVente(v2); ventes.push(v2);
    await T.prixUnitaire(p, L.cip(PX), prix + 7);
    const cle = `${v2}:${PX.id}`;
    verrou = require('child_process').spawn('mariadb', [...ENV_E2E.MARIADB, '--default-character-set=utf8mb4', ENV_E2E.BASE], { stdio: ['pipe', 'ignore', 'ignore'] });
    verrou.stdin.end(`SET SESSION innodb_lock_wait_timeout = 60; START TRANSACTION; INSERT INTO t_tache_interne (id, type, reference, produit_id, quantite, auteur_id, cree_le) `
      + `VALUES ('ZZE2E-verrou', 'PRIX_MODIFIE', '${cle}', 'ZZE2E', 0, 'ZZE2E', NOW()); SELECT SLEEP(25); ROLLBACK;\n`);
    const finVerrou = new Promise((x) => verrou.on('exit', x));
    await p.waitForTimeout(2000);
    const debut = Date.now();
    const clo2 = await T.cloturer(p);
    const duree = Date.now() - debut;
    ok('B. Tâches verrouillées par une autre connexion : la vente se valide sans attendre (moins de 8 s)', clo2.success === true && duree < 8000
      && q(`SELECT str_STATUT FROM t_preenregistrement WHERE lg_PREENREGISTREMENT_ID = '${v2}'`) === 'is_Closed', JSON.stringify({ s: clo2.success, msg: clo2.msg, duree }));
    await finVerrou;
    verrou = null;
    const t2 = await T.attendreTaches(p, v2, 1, 40000);
    ok('B. Verrou levé : la tâche de la vente arrive ensuite, au bon prix', t2.length === 1 && t2[0].startsWith(`PRIX_MODIFIE|${PX.id}|1|${prix}|${prix + 7}|`), t2.join(' ; '));

    /* C. tache en attente ancienne : visible dans la vue par defaut du menu, comptee dans la pastille */
    exec(`INSERT INTO t_tache_interne (id, type, reference, produit_id, cip, libelle, quantite, stock_avant, vente_id, vente_ref, auteur_id, cree_le, statut) `
      + `SELECT 'ZZE2E-ancienne', 'VENTE_STOCK_NUL', CONCAT(lg_PREENREGISTREMENT_ID, ':ancienne'), '${PX.id}', '${L.cip(PX)}', 'ZZE2E ancienne', 2, 0, lg_PREENREGISTREMENT_ID, str_REF, '${A.ADMIN}', NOW() - INTERVAL 45 DAY, 'EN_ATTENTE' `
      + `FROM t_preenregistrement WHERE lg_PREENREGISTREMENT_ID = '${v2}'`);
    await T.ouvrirMenu(p);
    /* la liste vient par pages (28/12) : toutes les pages sont lues */
    await T.lireTva(p);
    const g = await T.lignesGrille(p);
    for (let i = await p.evaluate(() => { const s = Ext.ComponentQuery.query('tachesinternes #grille')[0].getStore(); return Math.ceil(s.getTotalCount() / s.pageSize); }); i > 1; i--) {
      await p.evaluate((n) => new Promise((f) => Ext.ComponentQuery.query('tachesinternes #grille')[0].getStore().loadPage(n, { callback: f })).then(() => true), i);
      g.push(...await T.lignesGrille(p));
    }
    const cpt = await api('GET', '../api/v1/taches-internes/compteur');
    const enAttente = g.filter((x) => x.statut === 'EN_ATTENTE').length;
    ok('C. Tâche en attente depuis 45 jours : visible à l\'ouverture du menu, et la liste compte autant de tâches que la pastille',
      g.some((x) => x.id === 'ZZE2E-ancienne') && enAttente + T.tva.n === cpt.enAttente, JSON.stringify({ visible: g.some((x) => x.id === 'ZZE2E-ancienne'), enAttente, cpt }));
    ok('Aucune fenêtre surgissante du navigateur', dialogues.length === 0, dialogues.join(' | '));
  } catch (e) {
    ok('Déroulé sans exception', false, e.stack || String(e));
  } finally {
    try { exec(`DROP TRIGGER IF EXISTS ${DECLENCHEUR}`); } catch (e) { ok('Retrait du déclencheur', false, e.message); }
    if (verrou) { verrou.kill(); }
    if (sess) { await sess.b.close().catch(() => {}); }
    await new Promise((x) => setTimeout(x, 3000));
    const listeVentes = ventes.length ? ventes.map((v) => `'${v}'`).join(',') : "''";
    const refs = q(`SELECT IFNULL(GROUP_CONCAT(CONCAT("'", str_REF, "'")), "''") FROM t_preenregistrement WHERE lg_PREENREGISTREMENT_ID IN (${listeVentes})`);
    if (T.TABLE_OK()) { exec(`DELETE FROM t_tache_interne WHERE vente_id IN (${listeVentes}) OR id IN ('ZZE2E-verrou', 'ZZE2E-ancienne')`); }
    exec(`DELETE FROM t_mouvementprice WHERE lg_FAMILLE_ID = '${PX.id}' AND str_REF IN (${refs})`);
    try { A.nettoyer(); } catch (e) { ok('Nettoyage des ventes', false, e.message); }
    /* prix et taux de marque remis ; dt_UPDATED ne se remet pas (declencheur t_famille_before_upd_tr : NOW() a toute
       mise a jour de la fiche, comme pour toute vente) */
    const [prixO, tauxO] = ficheAvant.split('|');
    exec(`UPDATE t_famille SET int_PRICE = ${prixO}, int_TAUX_MARQUE = ${tauxO === '' ? 'NULL' : tauxO} WHERE lg_FAMILLE_ID = '${PX.id}'`);
    ok('Nettoyage : tâches, traces de prix et déclencheur retirés, fiche remise', (!T.TABLE_OK() || q(`SELECT COUNT(*) FROM t_tache_interne WHERE vente_id IN (${listeVentes}) OR id LIKE 'ZZE2E%'`) === '0')
      && q(`SELECT COUNT(*) FROM information_schema.TRIGGERS WHERE TRIGGER_NAME = '${DECLENCHEUR}'`) === '0'
      && q(`SELECT CONCAT_WS('|', int_PRICE, IFNULL(int_TAUX_MARQUE, '')) FROM t_famille WHERE lg_FAMILLE_ID = '${PX.id}'`) === ficheAvant,
      `taches ${T.TABLE_OK() ? q(`SELECT COUNT(*) FROM t_tache_interne WHERE vente_id IN (${listeVentes}) OR id LIKE 'ZZE2E%'`) : '-'} ; fiche ${q(`SELECT CONCAT_WS('|', int_PRICE, IFNULL(int_TAUX_MARQUE, '')) FROM t_famille WHERE lg_FAMILLE_ID = '${PX.id}'`)} / ${ficheAvant}`);
    process.exit(A.bilan() ? 1 : 0);
  }
})();
