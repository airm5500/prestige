/* LENTEUR CONSTATEE A L'ANNULATION D'UN TICKET (09/12) : mesure, pas un test de non-regression.
 * Ventes au comptant de 1, 5, 15 et 40 lignes (produits differents, quantites 1 a 3), cloturees par l'API de l'ecran
 * de vente, puis annulees par la route du bouton « Annuler » (vente-motifs/annulation) avec un motif. Pour chaque
 * annulation : temps de la requete, et nombre d'ecritures laissees en base (mouvements de stock, lignes copiees).
 * MESURE_PROFIL=1 : fichier jstack.txt attendu a cote (echantillonnage fait par le script appelant).
 * Retours du 11/12 (point D) : pour chaque annulation, pages lues sur le disque par MariaDB pendant l'appel
 * (Innodb_buffer_pool_reads, compteur global : a lancer seul, sous le verrou global) et pages demandees.
 * Tout le jeu d'essai est retire, stocks remis.
 * Lancement seul : node src/test/e2e/perf/mesure-annulation-vente-0912.js
 */
const C = require('../audits/commun');
const { q } = C;

const TAILLES = (process.env.TAILLES || '1,5,15,40').split(',').map(Number);

(async () => {
  C.ouvrirCaisse();
  const max = Math.max(...TAILLES);
  const produits = [];
  for (let i = 0; i < max; i++) {
    produits.push(C.produit(20 + i, 500));
  }
  const sess = await C.connecter();
  const { api } = sess;
  const res = [];
  try {
    const VC = C.venteComptant(api);
    /* une annulation a blanc d'abord : premier appel (chargement des classes) hors mesure */
    for (const n of [1, ...TAILLES]) {
      let v = null;
      for (let i = 0; i < n; i++) {
        v = await VC.ajouter(produits[i], 1 + (i % 3), v);
      }
      const c = await VC.cloturer(v);
      if (!c.success) {
        console.log('cloture refusee', n, JSON.stringify(c).slice(0, 200));
        continue;
      }
      if (process.env.PAUSE_AVANT && n === max) {
        require('fs').writeFileSync(process.env.PAUSE_AVANT, v);
        await new Promise((r) => setTimeout(r, 4000));
      }
      if (process.env.MARQUEUR) { require('fs').appendFileSync(process.env.MARQUEUR, `debut ${n} ${new Date().toISOString()}${String.fromCharCode(10)}`); }
      const compteurs = () => Object.fromEntries(q("SHOW GLOBAL STATUS WHERE Variable_name IN ('Innodb_buffer_pool_reads', 'Innodb_buffer_pool_read_requests')")
        .split(/\r?\n/).filter(Boolean).map((l) => l.split('\t')).map(([k, x]) => [k, Number(x)]));
      const c0 = compteurs();
      const t0 = Date.now();
      const r = await api('POST', '../api/v1/vente-motifs/annulation/' + v, { motifId: 'MVA_SAISIE', commentaire: '' });
      const ms = Date.now() - t0;
      const c1 = compteurs();
      const disque = c1.Innodb_buffer_pool_reads - c0.Innodb_buffer_pool_reads;
      const demandes = c1.Innodb_buffer_pool_read_requests - c0.Innodb_buffer_pool_read_requests;
      if (process.env.MARQUEUR) { require('fs').appendFileSync(process.env.MARQUEUR, `fin ${n} ${new Date().toISOString()}${String.fromCharCode(10)}`); }
      const mvt = q(`SELECT COUNT(*) FROM HMvtProduit WHERE lg_PREENREGISTREMENT_DETAIL_ID IN (SELECT d.lg_PREENREGISTREMENT_DETAIL_ID FROM t_preenregistrement_detail d JOIN t_preenregistrement a ON a.lg_PREENREGISTREMENT_ID = d.lg_PREENREGISTREMENT_ID WHERE a.lg_PREENGISTREMENT_ANNULE_ID = '${v}')`);
      res.push({ lignes: n, ms, success: r.success, mvt, disque, demandes });
      console.log(`${n} ligne(s) : ${ms} ms, success=${r.success}, mouvements=${mvt}, pages lues sur disque=${disque}, pages demandees=${demandes}${r.success ? '' : ' ' + r.msg}`);
    }
    /* rechargement de la liste apres annulation (doSearch) : premiere page du jour */
    const t1 = Date.now();
    const l = await api('GET', '../api/v1/ventestats?start=0&limit=25&page=1&dtStart=' + new Date().toISOString().slice(0, 10)
      + '&dtEnd=' + new Date().toISOString().slice(0, 10) + '&onlyAvoir=false&sansBon=false');
    console.log(`liste des ventes (page 1) : ${Date.now() - t1} ms, http=${l.http}`);
  } finally {
    await sess.b.close().catch(() => {});
    C.nettoyer();
    console.log(JSON.stringify(res));
    process.exit(0);
  }
})();
