/* TICKET RNE ET BOUTON « PRODUCTION / TEST » DE LA FNE (25/12) : le ticket suit le menu « Paramètres FNE », comme les
 * factures. Avant, il utilisait toujours l'adresse et la clé du fichier du serveur, même en mode Test.
 *
 * AUCUN APPEL REEL A LA FNE : les deux comptes sont réglés sur un faux serveur local (127.0.0.1) avant toute vente, et le
 * test s'arrête si ce n'est pas le cas. Ventes et annulations par le vrai écran ; relance par l'écran de suivi.
 *  1. mode Test : la vente part sur le compte Test (clé, point de vente), rien sur l'autre ; base, reçu et écran de suivi
 *     disent TEST, sans valeur fiscale ; le bloc « company » (clé) n'est pas gardé ;
 *  2. retour en Production : la même vente reste à certifier ; relancée à l'écran, elle part sur le compte Production et
 *     le reçu perd la mention ; une seconde relance n'envoie rien ;
 *  3. vente certifiée en Production, annulée en mode Test : aucun avoir envoyé sur le compte Test ; revenue en Production,
 *     « Émettre l'avoir » part sur le compte Production ;
 *  4. vente certifiée en Test, annulée en Production : aucun appel ;
 *  5. compte Test sans clé lisible et refus de la FNE : vente enregistrée, non certifiée, clé jamais montrée.
 *  6. contre-verification du 25/12 : vente annulee pendant sa certification (avoir emis) ; vente non close jamais
 *     envoyee ; reglage FNE illisible (table absente) : l'annulation repond quand meme ; reponse simulee en Production :
 *     le recu dit TEST.
 * Lancement : BASE=... DB_TEST=laborex_v1_db E2E_BASE_LIBRE=1 node src/test/e2e/rne/test-rne-compte-fne-2512.js
 */
const http = require('http');
const L = require('../ligne-comptant/commun');
const K = require('../kit/vente-kit');
const { ok, q, exec, A, vues } = L;
const PORT = Number(process.env.FAUX_FNE_PORT || 18997), S = 'zze2e_rne_' + process.pid;
const CLE = { PRODUCTION: 'ZZE2E-CLE-PROD-5521', TEST: 'ZZE2E-CLE-TEST-6632' }, PDV = { PRODUCTION: 'ZZE2E PDV PROD', TEST: 'ZZE2E PDV TEST' };
const adresse = (m) => `http://127.0.0.1:${PORT}/${m}/external/invoices/sign`;
const appels = []; let numero = 0, refuser = false, retard = 0;
const faux = http.createServer((rq, rp) => {
  let corps = ''; rq.on('data', (d) => { corps += d; });
  rq.on('end', () => {
    const mode = rq.url.split('/')[1], avoir = /\/refund$/.test(rq.url), n = ++numero, j = JSON.parse(corps || '{}');
    appels.push({ mode, avoir, url: rq.url, cle: String(rq.headers.authorization || '').replace('Bearer ', ''), corps: j });
    rp.setHeader('Content-Type', 'application/json');
    if (retard && !avoir) { const r = retard; retard = 0; return setTimeout(() => repondre(rp, mode, avoir, n, j), r); }
    if (refuser) { rp.statusCode = 400; return rp.end(JSON.stringify({ message: 'jeton ' + CLE[mode] + ' refuse' })); }
    repondre(rp, mode, avoir, n, j);
  });
});
function repondre(rp, mode, avoir, n, j) {
    const id = `ZZE2E-${mode}-${process.pid}-${n}`, company = { apiKey: CLE[mode] };
    rp.end(JSON.stringify({ reference: (avoir ? 'A' : 'F') + mode + n, token: `http://127.0.0.1:${PORT}/${mode}/verification/${id}`, company,
      invoice: avoir ? undefined : { id, company, items: (j.items || []).map((x, i) => ({ id: id + '-L' + i, quantity: x.quantity || 1 })) } }));
}
const { execFileSync } = require('child_process');
function simulation(m) {
  const env = Object.assign({}, process.env, { AS_JAVA: process.env.AS_JAVA || 'C:/Program Files/Eclipse Adoptium/jdk-17.0.20.101-hotspot' });
  const args = ['--port', process.env.RNE_ASADMIN_PORT || '11048'].concat(m ? ['create-system-properties', 'prestige.rne.simulation=' + m] : ['delete-system-property', 'prestige.rne.simulation']);
  try { execFileSync('cmd', ['/c', process.env.ASADMIN || 'D:/payara5/payara5/bin/asadmin.bat'].concat(args), { env, encoding: 'utf8', stdio: 'pipe' }); } catch (e) { if (m) { throw e; } }
}
const ligne = (id) => { const r = q("SELECT CONCAT_WS('|', statut, IFNULL(mode,''), montant, IFNULL(reference,''), IFNULL(avoir_reference,''), essais, IFNULL(message,''), IFNULL(avoir_message,'')) FROM t_rne_vente WHERE vente_id = '" + id + "'");
  if (!r) { return null; } const c = r.split('|'); return { statut: c[0], mode: c[1], montant: Number(c[2]), reference: c[3], avoir: c[4], essais: Number(c[5]), message: c[6], avoirMessage: c[7] }; };
const mode = (m) => exec("UPDATE fne_mode SET mode = '" + m + "' WHERE id = 1");
const recu = (p, id) => p.evaluate(async (v) => (await fetch('../api/v1/rne/' + v + '/recu')).json(), id);
async function vendre(p, P, n) {
  await L.nouvelleVente(p);
  await L.taperArticle(p, L.cip(P));
  if (n > 1) { await K.taperQd(p, K.ligneDe(await K.grille(p), P).id, n); }
  const id = await L.venteCourante(p); L.noterVente(id);
  const fin = await K.terminerComptant(p);
  return { id, fin };
}
/* écran de suivi, toutes les ventes ; ligne de la vente cliquée */
async function suivi(p, id) {
  await L.ouvrirEcran(p, 'suivirne');
  await L.visible(p, 'suivirne #rneGrille');
  await p.waitForFunction(() => !Ext.ComponentQuery.query('suivirne #rneGrille')[0].getStore().isLoading(), null, { timeout: 30000 });
  await p.evaluate(() => { const c = Ext.ComponentQuery.query('suivirne #rneStatut')[0]; c.setValue('TOUS'); c.fireEvent('select', c); });
  await p.waitForFunction((v) => { const s = Ext.ComponentQuery.query('suivirne #rneGrille')[0].getStore(); return !s.isLoading() && s.findExact('venteId', v) >= 0; }, id, { timeout: 30000 });
  await p.waitForTimeout(500);
  const n = await p.evaluate((v) => { const g = Ext.ComponentQuery.query('suivirne #rneGrille')[0], x = g.getView().getNode(g.getStore().findExact('venteId', v)); x.scrollIntoView({ block: 'nearest' }); x.id = x.id || 'rne-ligne'; return x.id; }, id);
  await p.click('#' + n + ' td'); await p.waitForTimeout(400);
  return p.evaluate((v) => { const g = Ext.ComponentQuery.query('suivirne #rneGrille')[0], d = (i) => !Ext.ComponentQuery.query('suivirne ' + i)[0].isDisabled();
    return { texte: g.getView().getNode(g.getStore().findExact('venteId', v)).textContent, relancer: d('#rneRelancer'), avoir: d('#rneAvoir'),
      bandeau: Array.from(document.querySelectorAll('.prestige-bandeau-fne')).some((e) => e.offsetWidth > 0) }; }, id);
}
async function agir(p, bouton, action, deux) {
  if (deux) { await vues.cliquer(p, 'suivirne ' + bouton); await p.waitForTimeout(600); }
  const [r] = await Promise.all([p.waitForResponse((x) => new RegExp('/api/v1/rne/.*/' + action).test(x.url()), { timeout: 60000 }), vues.cliquer(p, 'suivirne ' + bouton)]);
  const j = await r.json(); await p.waitForTimeout(1200); return j;
}

(async () => {
  await new Promise((r, j) => { faux.once('error', j); faux.listen(PORT, '127.0.0.1', r); });
  q(`CREATE TABLE ${S}_mode AS SELECT * FROM fne_mode; CREATE TABLE ${S}_compte AS SELECT * FROM fne_compte`);
  const jour0 = Number(q('SELECT IFNULL(MAX(id), 0) FROM fne_journal'));
  const P = [L.produitSimple(3), L.produitSimple(4), L.produitSimple(5), L.produitSimple(6)];
  A.ouvrirCaisse(); A.parametre('KEY_RNE_TICKET', '1'); A.parametre('KEY_LIGNE_COMPTANT_VO', '1'); A.parametre('KEY_ANNULER_VENTE_LIEE', '1'); A.parametre('KEY_PRIX_REF_CAISSE', '0');
  let sess = null;
  try {
    sess = await L.connecterEtOuvrirVente();
    const { p } = sess;
    /* reglages par le service de l'ecran « Paramètres FNE » (l'écran lui-même : fne/test-comptes-fne-2212.js) */
    const reglages = [];
    for (const m of ['PRODUCTION', 'TEST']) {
      reglages.push(await p.evaluate(async ([m, c]) => { const r = await fetch('../api/v1/fne-parametres/comptes/' + m, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(c) }); return r.status + ' ' + (await r.text()).slice(0, 200); }, [m, { url: adresse(m), pointDeVente: PDV[m], cle: CLE[m] }]));
    }
    const locaux = q(`SELECT COUNT(*) FROM fne_compte WHERE url LIKE 'http://127.0.0.1:${PORT}/%' AND cle_chiffree IS NOT NULL`) === '2';
    ok('Les deux comptes sont réglés sur le faux serveur local', locaux, reglages.join(' | '));
    if (!locaux) { throw new Error('comptes FNE non locaux : test arrêté avant toute vente'); }

    /* 1. mode Test */
    mode('TEST');
    const v1 = await vendre(p, P[0], 3), b1 = ligne(v1.id), a1 = appels.slice();
    ok('Mode Test : un seul envoi, sur le compte Test (adresse, clé, point de vente)', a1.length === 1 && a1[0].mode === 'TEST' && a1[0].cle === CLE.TEST && a1[0].corps.pointOfSale === PDV.TEST && a1[0].corps.template === 'B2C',
      JSON.stringify(a1.map((x) => [x.url, x.cle.slice(0, 14), x.corps.pointOfSale])));
    ok('Base : ticket certifié, noté TEST, montant = net de l\'écran', b1 && b1.statut === 'CERTIFIE' && b1.mode === 'TEST' && b1.montant === v1.fin.net, JSON.stringify(b1) + ' net ' + v1.fin.net);
    const r1 = await recu(p, v1.id), mentions = (r) => (r.lignes || []).filter((x) => x === '*** TEST FNE - SANS VALEUR FISCALE ***').length;
    ok('Reçu : mention « sans valeur fiscale » en tête et en pied, point de vente Test', mentions(r1) === 2 && /SANS VALEUR FISCALE/.test(r1.lignes[0]) && r1.lignes.includes('POINT DE VENTE : ' + PDV.TEST), JSON.stringify(r1.lignes));
    ok('La clé n\'est gardée nulle part dans le ticket', q("SELECT COUNT(*) FROM t_rne_vente WHERE vente_id = '" + v1.id + "' AND CONCAT_WS(' ', reponse, message) LIKE '%ZZE2E-CLE%'") === '0' && !JSON.stringify(v1.fin).includes('ZZE2E-CLE'));
    let e = await suivi(p, v1.id);
    ok('Écran de suivi : bandeau du mode Test, ligne marquée TEST, rien à relancer', e.bandeau && /TEST/.test(e.texte) && !e.relancer, JSON.stringify(e));

    /* 2. retour en Production */
    mode('PRODUCTION'); appels.length = 0;
    e = await suivi(p, v1.id);
    ok('Production : la vente certifiée en Test reste à certifier (bouton actif)', e.relancer && !e.bandeau, JSON.stringify(e));
    const rel = await agir(p, '#rneRelancer', 'relancer'), b1b = ligne(v1.id), r1b = await recu(p, v1.id);
    ok('Relance : envoyée une fois, sur le compte Production', rel.success === true && appels.length === 1 && appels[0].mode === 'PRODUCTION' && appels[0].cle === CLE.PRODUCTION && b1b.mode === 'PRODUCTION' && b1b.montant === b1.montant, JSON.stringify(b1b));
    ok('Reçu de Production : plus aucune mention de test, référence = base', mentions(r1b) === 0 && r1b.reference === b1b.reference && r1b.lignes.includes('POINT DE VENTE : ' + PDV.PRODUCTION), JSON.stringify(r1b.lignes));
    await p.evaluate(async (v) => (await fetch('../api/v1/rne/' + v + '/relancer', { method: 'POST' })).json(), v1.id);
    mode('TEST');
    await p.evaluate(async (v) => (await fetch('../api/v1/rne/' + v + '/relancer', { method: 'POST' })).json(), v1.id);
    ok('Certifiée en Production : jamais renvoyée, ni en Production ni en Test', appels.length === 1 && ligne(v1.id).mode === 'PRODUCTION', String(appels.length));

    /* 3. annulation en mode Test d'une vente de Production */
    appels.length = 0;
    const ref = (id) => q("SELECT str_REF FROM t_preenregistrement WHERE lg_PREENREGISTREMENT_ID = '" + id + "'");
    await L.annulerVente(p, ref(v1.id));
    const b3 = ligne(v1.id);
    ok('Annulée en mode Test : aucun avoir envoyé au compte Test, à traiter, motif clair', appels.length === 0 && b3.statut === 'AVOIR_ECHEC' && /repassez en Production/.test(b3.avoirMessage), JSON.stringify(b3));
    mode('PRODUCTION');
    e = await suivi(p, v1.id);
    const av = e.avoir ? await agir(p, '#rneAvoir', 'avoir', true) : { bouton: 'inactif' };
    ok('« Émettre l\'avoir » en Production : un avoir, sur le compte Production, de la bonne vente', av.success === true && appels.length === 1 && appels[0].avoir && appels[0].cle === CLE.PRODUCTION && ligne(v1.id).statut === 'AVOIR_CERTIFIE', JSON.stringify(av) + ' ' + appels.map((x) => x.url).join(','));

    /* 4. vente de Test annulee en Production */
    mode('TEST');
    const v4 = await vendre(p, P[1], 2);
    mode('PRODUCTION'); appels.length = 0;
    await L.annulerVente(p, ref(v4.id));
    ok('Vente de Test annulée en Production : aucun appel, rien à traiter', appels.length === 0 && ligne(v4.id).statut === 'SANS_OBJET', JSON.stringify(ligne(v4.id)));

    /* 5. refus, puis cle illisible */
    refuser = true; mode('TEST');
    const v5 = await vendre(p, P[2], 1), b5 = ligne(v5.id); refuser = false;
    ok('Refus de la FNE : vente enregistrée, non certifiée, clé masquée', v5.fin.success !== false && b5.statut === 'NON_CERTIFIE' && b5.mode === 'TEST' && !/ZZE2E-CLE/.test(b5.message + JSON.stringify(v5.fin)) && /\*\*\*/.test(b5.message), JSON.stringify(b5));
    exec("UPDATE fne_compte SET cle_chiffree = CONCAT('v1:', TO_BASE64(REPEAT('x', 40))) WHERE mode = 'TEST'"); appels.length = 0;
    const v6 = await vendre(p, P[3], 1), b6 = ligne(v6.id);
    ok('Clé Test illisible : vente enregistrée, aucun envoi (surtout pas en Production), motif clair', q("SELECT str_STATUT FROM t_preenregistrement WHERE lg_PREENREGISTREMENT_ID = '" + v6.id + "'") === 'is_Closed'
      && appels.length === 0 && b6 && b6.statut === 'NON_CERTIFIE' && /illisible/.test(b6.message), JSON.stringify(b6));
    /* 6. contre-verification */
    const poster = (u) => p.evaluate(async (x) => { const r = await fetch('../api/v1/' + x, { method: 'POST' }); return r.status; }, u);
    const annuler = (id) => p.evaluate(async (v) => { const r = await fetch('../api/v1/vente/annulation/' + v); const t = await r.text(); let j = {}; try { j = JSON.parse(t); } catch (e) { /* page d'erreur */ } return { http: r.status, success: j.success, rne: j.rne }; }, id);
    mode('PRODUCTION'); refuser = true;
    const v7 = await vendre(p, P[0], 1); refuser = false; appels.length = 0; retard = 5000;
    exec("DELETE FROM t_rne_vente WHERE vente_id = '" + v7.id + "'"); /* premier envoi : aucune ligne de suivi encore visible */
    const enCours = poster('rne/' + v7.id + '/relancer'); await p.waitForTimeout(1500);
    const a7 = await annuler(v7.id); await enCours; await p.waitForTimeout(500);
    const b7 = ligne(v7.id);
    ok('Vente annulée pendant sa certification : l\'avoir est émis (ou reste à traiter), jamais oublié', a7.success === true && ['AVOIR_CERTIFIE', 'AVOIR_ECHEC'].includes(b7.statut), JSON.stringify(b7) + ' ' + appels.map((x) => x.url).join(','));

    const v8 = await vendre(p, P[1], 1); /* close et certifiee */
    await L.nouvelleVente(p); await L.taperArticle(p, L.cip(P[2]));
    const v9 = await L.venteCourante(p); L.noterVente(v9); appels.length = 0;
    await poster('rne/' + v9 + '/relancer');
    ok('Vente non close : jamais envoyée à la FNE, absente du suivi', appels.length === 0 && ligne(v9) === null, appels.length + ' ' + JSON.stringify(ligne(v9)));

    exec('RENAME TABLE fne_mode TO ' + S + '_absente');
    let a8; try { a8 = await annuler(v8.id); } finally { exec('RENAME TABLE ' + S + '_absente TO fne_mode'); }
    ok('Réglage FNE illisible : l\'annulation répond normalement, la vente est annulée', a8.http === 200 && a8.success === true && q("SELECT b_IS_CANCEL + 0 FROM t_preenregistrement WHERE lg_PREENREGISTREMENT_ID = '" + v8.id + "'") === '1', JSON.stringify(a8));

    /* table des tickets illisible : ni la vente ni l'annulation n'en souffrent, le motif est garde */
    const v13 = await vendre(p, P[2], 1), motif13 = q('SELECT MIN(id) FROM t_motif_vente_annulation WHERE NOT texte_libre');
    const annulee = (id) => q("SELECT CONCAT(b_IS_CANCEL + 0, '/', (SELECT COUNT(*) FROM vente_motif m WHERE m.vente_id = v.lg_PREENREGISTREMENT_ID)) FROM t_preenregistrement v WHERE v.lg_PREENREGISTREMENT_ID = '" + id + "'");
    exec('RENAME TABLE t_rne_vente TO ' + S + '_ticket');
    let a13, v14 = null, x14 = '';
    try {
      a13 = await p.evaluate(async ([v, m]) => { const r = await fetch('../api/v1/vente-motifs/annulation/' + v, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ motifId: m }) }); const t = await r.text(); let j = {}; try { j = JSON.parse(t); } catch (e) { /* page d'erreur */ } return { http: r.status, success: j.success }; }, [v13.id, motif13]);
      try { v14 = await vendre(p, P[2], 1); } catch (e) { x14 = String(e).slice(0, 160); }
    } finally { exec('RENAME TABLE ' + S + '_ticket TO t_rne_vente'); }
    ok('Table des tickets illisible : annulation normale, motif gardé', a13.http === 200 && a13.success === true && annulee(v13.id) === '1/1', JSON.stringify(a13) + ' ' + annulee(v13.id));
    ok('Table des tickets illisible : la vente se termine normalement', !!v14 && v14.fin.success !== false && q("SELECT str_STATUT FROM t_preenregistrement WHERE lg_PREENREGISTREMENT_ID = '" + v14.id + "'") === 'is_Closed', x14 || JSON.stringify(v14 && v14.fin).slice(0, 200));

    /* vente assurance et sa vente comptant liee, annulees ensemble : un avoir chacune */
    const org = A.tiersPayant('RNEL', '1'); await A.clientAssure(sess.api, 'RNEL', [{ tp: org, taux: 70 }]);
    await L.nouvelleVente(p); await L.passerEnAssurance(p); await L.choisirClient(p, L.MARQUE + ' RNEL'); await L.saisirBon(p, 1, L.MARQUE + '-RNEL');
    await L.taperArticle(p, L.cip(P[0])); await L.taperArticle(p, L.cip(P[1])); await L.cocher(p, L.cip(P[1]));
    const v11 = await L.venteCourante(p); L.noterVente(v11);
    const c11 = await L.terminerVente(p, false), v12 = c11.venteLiee; L.noterVente(v12);
    ok('Vente assurance et vente comptant liée : une certification chacune, part du client seulement', !!v12 && ligne(v11) && ligne(v11).statut === 'CERTIFIE' && ligne(v12).statut === 'CERTIFIE' && ligne(v11).montant < P[0].pu, JSON.stringify([ligne(v11), v12 && ligne(v12)]));
    appels.length = 0;
    const motif = q('SELECT MIN(id) FROM t_motif_vente_annulation WHERE NOT texte_libre');
    const a11 = await p.evaluate(async ([v, m]) => (await fetch('../api/v1/vente-motifs/annulation/' + v, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ motifId: m, avecLiee: true }) })).json(), [v11, motif]);
    ok('Annulées ensemble : un avoir pour chacune', a11.success === true && appels.filter((x) => x.avoir).length === 2 && ligne(v11).statut === 'AVOIR_CERTIFIE' && ligne(v12).statut === 'AVOIR_CERTIFIE', JSON.stringify([a11.msg, ligne(v11).statut, ligne(v12).statut, appels.length]));

    simulation('ok'); appels.length = 0;
    const v10 = await vendre(p, P[3], 1), r10 = await recu(p, v10.id);
    ok('Réponse simulée en Production : aucun envoi, reçu marqué « sans valeur fiscale »', appels.length === 0 && ligne(v10.id).statut === 'CERTIFIE' && mentions(r10) === 2, JSON.stringify(ligne(v10.id)) + ' ' + mentions(r10));
    simulation(null);
    ok('Aucune erreur JavaScript', sess.erreurs.length === 0, sess.erreurs.join(' | '));
  } catch (x) { ok('Parcours sans exception', false, x.stack); }
  finally {
    if (sess) { L.noterVente(await L.venteCourante(sess.p).catch(() => null)); await sess.b.close().catch(() => {}); }
    faux.close(); simulation(null);
    if (q("SHOW TABLES LIKE '" + S + "_absente'")) { exec('RENAME TABLE ' + S + '_absente TO fne_mode'); }
    q(`REPLACE INTO fne_mode SELECT * FROM ${S}_mode; DELETE FROM fne_compte; INSERT INTO fne_compte SELECT * FROM ${S}_compte; DELETE FROM fne_journal WHERE id > ${jour0}; DROP TABLE ${S}_mode; DROP TABLE ${S}_compte`);
    exec('DELETE FROM t_rne_vente WHERE vente_id IN (' + A.liste(A.ventesDuTest()) + ')');
    A.nettoyer();
    ok('Réglages FNE remis', q(`SELECT COUNT(*) FROM fne_compte WHERE url LIKE '%127.0.0.1:${PORT}%'`) === '0');
    process.exit(A.bilan() ? 1 : 0);
  }
})();
