/* BONS PAR ORGANISME : RECAPITULATIF PAR GROUPE (demande du 02/12).
 * « on n'a pas le nombre de bons par tiers payant, est-il possible d'avoir une 2e edition par groupe ? avec le total par
 * tiers payant et le groupe lui-meme ». Imprimer > « Récapitulatif par groupe » : pour chaque groupe, une ligne par tiers
 * payant (nombre de bons, montant attendu), le total du groupe ; puis le total general. Memes filtres que la liste.
 *
 * Jeu d'essai (retire a la fin) : groupe d'essai G avec deux organismes, A (2 ventes, quantites 1 et 3) et B (1 vente,
 * quantite 2) ; organisme C sans groupe (1 vente, quantite 1) ; taux differents (80 %, 70 %, 100 %).
 * Parcours (1280×600) : menu « Bons par organisme », onglet « Bons » (periode du jour), Imprimer > Récapitulatif par
 * groupe (clic sur la fleche du bouton, puis sur l'entree) ; le PDF ouvert est relu (pdftotext).
 * Controles :
 *  - rapprochement : pour A, B, C, nombre de bons et montant du PDF = base = liste de l'ecran (API facture-subro/list) ;
 *  - total du groupe G = A + B (bons et montant), C sous « SANS GROUPE », SANS GROUPE en dernier ;
 *  - total general du PDF = nombre et somme de tous les bons de la periode a l'ecran (« Total Attendu ») et en base ;
 *  - filtre organisme A : le recapitulatif ne porte que sur A ;
 *  - delai : PDF servi en moins de 15 s ; bilan : rien n'est ecrit ; aucune erreur JavaScript.
 * Lancement seul : node src/test/e2e/facturation/test-bons-recap-groupe-0212.js
 */
const fs = require('fs');
const path = require('path');
const { execFileSync } = require('child_process');
const C = require('../audits/commun');
const V = require('../outils/vues');
const { ok, q, exec, MARQUE } = C;
const GROUPE = MARQUE + ' RG';
const FORM = { 'Content-Type': 'application/x-www-form-urlencoded' };
const L = 'facturesubrogatoireother';
const PLAFOND_MS = 15000;
const num = (t) => Number(String(t).replace(/[\s  ]/g, '').replace(/F$/, ''));

(async () => {
  C.ouvrirCaisse();
  exec("DELETE FROM t_groupe_tierspayant WHERE str_LIBELLE = '" + GROUPE + "'; INSERT INTO t_groupe_tierspayant (str_LIBELLE) VALUES ('" + GROUPE + "')");
  const g = q("SELECT lg_GROUPE_ID FROM t_groupe_tierspayant WHERE str_LIBELLE = '" + GROUPE + "'");
  const PR = C.produit(8, 500, "AND f.lg_CODE_TVA_ID IN (SELECT lg_CODE_TVA_ID FROM t_code_tva WHERE int_VALUE = 0)");
  const sess = await C.connecter();
  const { p, api, erreurs } = sess;
  await p.setViewportSize({ width: 1280, height: 600 });
  const VO = C.venteAssurance(api);
  const requetes = []; p.on('request', (r) => { if (r.url().indexOf('facture-subro/list') >= 0) { requetes.push(r.url()); } });
  const dossier = fs.mkdtempSync(path.join(C.ENV_E2E.TMP || require('os').tmpdir(), 'recap-groupe-'));
  const traces = () => q("SELECT CONCAT((SELECT COUNT(*) FROM t_facture), '/', (SELECT COUNT(*) FROM t_facture_detail), '/', (SELECT COUNT(*) FROM t_preenregistrement_compte_client_tiers_payent))");

  try {
    /* ---- jeu d'essai ---- */
    const assure = async (code, taux, groupe) => {
      const tp = C.tiersPayant(code, '1', groupe ? 'lg_GROUPE_ID = ' + groupe : '');
      const cl = await C.clientAssure(api, code, [{ tp, taux }]);
      const vendre = async (n, qte) => VO.vendre(cl, [{ lien: cl.lien(tp), taux, bon: MARQUE + '-' + code + '-' + n }], PR, qte);
      return { tp, nom: q("SELECT str_NAME FROM t_tiers_payant WHERE lg_TIERS_PAYANT_ID = '" + tp + "'"), vendre };
    };
    const A = await assure('RGA', 80, g), B = await assure('RGB', 70, g), Cc = await assure('RGC', 100, null);
    await A.vendre(1, 1); await A.vendre(2, 3); await B.vendre(1, 2); await Cc.vendre(1, 1);
    const base = (tp) => q("SELECT CONCAT(COUNT(*), '|', COALESCE(SUM(t.int_PRICE), 0)) FROM t_preenregistrement_compte_client_tiers_payent t"
      + " JOIN t_compte_client_tiers_payant l ON l.lg_COMPTE_CLIENT_TIERS_PAYANT_ID = t.lg_COMPTE_CLIENT_TIERS_PAYANT_ID"
      + " JOIN t_preenregistrement v ON v.lg_PREENREGISTREMENT_ID = t.lg_PREENREGISTREMENT_ID"
      + " WHERE l.lg_TIERS_PAYANT_ID = '" + tp + "' AND v.b_IS_CANCEL = 0 AND v.int_PRICE > 0 AND v.str_STATUT = 'is_Closed' AND DATE(v.dt_UPDATED) = CURDATE()").split('|').map(Number);
    const bA = base(A.tp), bB = base(B.tp), bC = base(Cc.tp);
    ok('Jeu d\'essai : A 2 bons, B 1 bon (groupe ' + MARQUE + ' RG), C 1 bon sans groupe ; montants différents',
      bA[0] === 2 && bB[0] === 1 && bC[0] === 1 && new Set([bA[1], bB[1], bC[1]]).size === 3 && !!g, JSON.stringify({ bA, bB, bC, g }));
    const traces0 = traces();

    /* ---- ecran ---- */
    await V.ouvrirMenu(p, 'GESTION COURANTE', 'Liste des Bons par Organisme');
    await p.waitForFunction((x) => Ext.ComponentQuery.query(x).some((c) => c.isVisible(true)), L, { timeout: 60000 });
    await p.waitForFunction((x) => { const c = Ext.ComponentQuery.query(x).find((y) => y.isVisible(true)); return c && !c.down('gridpanel').getStore().isLoading(); }, L, { timeout: 60000 });
    await p.waitForTimeout(800);

    /* API de la liste (tous les bons de la periode, comme l'impression) */
    const listeEcran = async () => {
      const u = requetes[requetes.length - 1].replace(/([?&])limit=\d+/, '$1limit=100000').replace(/([?&])start=\d+/, '$1start=0').replace(/([?&])page=\d+/, '$1page=1');
      return p.evaluate(async (x) => (await fetch(x)).json(), u);
    };
    const liste = await listeEcran();
    const lignesApi = (liste.data || []);
    const parTp = (nom) => { const l = lignesApi.filter((x) => x.tiersPayantLibelle === nom); return [l.length, l.reduce((s, x) => s + x.intPRICE, 0)]; };
    const totalEcran = await p.evaluate((x) => { const c = Ext.ComponentQuery.query(x).find((y) => y.isVisible(true)), m = c.down('#montant'); return m ? m.getValue() : null; }, L);

    const imprimer = async (nom) => {
      const pop = p.waitForEvent('popup', { timeout: 20000 }); pop.catch(() => {});
      const box = await p.evaluate((x) => { const c = Ext.ComponentQuery.query(x).find((y) => y.isVisible(true)), b = c.down('#printable'), r = b.getEl().dom.getBoundingClientRect(); return { x: r.right - 6, y: r.top + r.height / 2 }; }, L);
      await p.mouse.click(box.x, box.y);
      await p.waitForFunction(() => { const i = Ext.ComponentQuery.query('#printRecap')[0]; return i && i.isVisible(); }, null, { timeout: 10000 });
      const id = await p.evaluate(() => Ext.ComponentQuery.query('#printRecap')[0].getEl().id);
      const t0 = Date.now();
      await p.click('#' + id);
      const fen = await pop;
      const url = fen.url();
      await fen.close().catch(() => {});
      const r = await p.evaluate(async (u) => {
        const rep = await fetch(u); const buf = new Uint8Array(await rep.arrayBuffer());
        let bin = ''; for (let i = 0; i < buf.length; i++) { bin += String.fromCharCode(buf[i]); }
        return { statut: rep.status, b64: btoa(bin) };
      }, url);
      const duree = Date.now() - t0;
      const f = path.join(dossier, nom + '.pdf');
      fs.writeFileSync(f, Buffer.from(r.b64, 'base64'));
      const texte = execFileSync('pdftotext', ['-enc', 'UTF-8', '-layout', f, '-'], { encoding: 'utf8' });
      fs.writeFileSync(f + '.txt', texte);
      return { url, statut: r.statut, duree, texte, pdf: fs.readFileSync(f).slice(0, 5).toString('latin1') };
    };
    const ligneTp = (texte, nom) => {
      const l = texte.split(/\r?\n/).find((x) => x.trim().startsWith(nom + ' ') || x.trim() === nom);
      if (!l) { return null; }
      const m = l.trim().slice(nom.length).trim().match(/^(\d+)\s+([\d\s  ]+F)$/);
      return m ? [Number(m[1]), num(m[2])] : null;
    };

    const r1 = await imprimer('recap');
    ok('Menu Imprimer > « Récapitulatif par groupe » : PDF servi (mode=recap) en moins de ' + PLAFOND_MS / 1000 + ' s',
      r1.statut === 200 && r1.pdf === '%PDF-' && /mode=recap/.test(r1.url) && r1.duree < PLAFOND_MS, r1.url + ' ; ' + r1.duree + ' ms');
    const t = r1.texte;
    const pA = ligneTp(t, A.nom), pB = ligneTp(t, B.nom), pC = ligneTp(t, Cc.nom);
    ok('Rapprochement A : PDF = base = écran (nombre de bons, montant attendu)', JSON.stringify(pA) === JSON.stringify(bA) && JSON.stringify(parTp(A.nom)) === JSON.stringify(bA), JSON.stringify({ pdf: pA, base: bA, ecran: parTp(A.nom) }));
    ok('Rapprochement B : PDF = base = écran', JSON.stringify(pB) === JSON.stringify(bB) && JSON.stringify(parTp(B.nom)) === JSON.stringify(bB), JSON.stringify({ pdf: pB, base: bB, ecran: parTp(B.nom) }));
    ok('Rapprochement C : PDF = base = écran', JSON.stringify(pC) === JSON.stringify(bC) && JSON.stringify(parTp(Cc.nom)) === JSON.stringify(bC), JSON.stringify({ pdf: pC, base: bC, ecran: parTp(Cc.nom) }));

    const blocG = t.slice(t.indexOf('GROUPE : ' + MARQUE + ' RG'), t.indexOf('TOTAL GROUPE ' + MARQUE + ' RG') + 200);
    const totG = (blocG.match(/TOTAL GROUPE .*?\(2 tiers payant\(s\)\)\s+(\d+)\s+([\d\s  ]+F)/) || []);
    ok('Groupe ' + MARQUE + ' RG : A et B dans le groupe, C absent ; total du groupe = A + B (' + (bA[0] + bB[0]) + ' bons, ' + (bA[1] + bB[1]) + ' F)',
      blocG.indexOf(A.nom) >= 0 && blocG.indexOf(B.nom) >= 0 && blocG.indexOf(Cc.nom) < 0 && Number(totG[1]) === bA[0] + bB[0] && num(totG[2] || '') === bA[1] + bB[1],
      JSON.stringify(totG.slice(1)) + ' ; ' + blocG.slice(0, 400));
    const iSans = t.lastIndexOf('GROUPE : SANS GROUPE'), groupes = (t.match(/GROUPE : /g) || []).length;
    ok('C sous « SANS GROUPE », en dernier groupe', iSans >= 0 && t.indexOf(Cc.nom, iSans) > iSans && t.indexOf('GROUPE : ', iSans + 5) < 0, 'groupes ' + groupes);

    const tg = (t.match(/TOTAL GENERAL \((\d+) groupe\(s\), (\d+) bon\(s\)\) : ([\d\s  ]+F)/) || []);
    const nbAll = lignesApi.length, sommeAll = lignesApi.reduce((s, x) => s + x.intPRICE, 0);
    ok('Total général du PDF = liste de l\'écran (' + nbAll + ' bons, ' + sommeAll + ' F, « Total Attendu » ' + totalEcran + ')',
      Number(tg[2]) === nbAll && num(tg[3] || '') === sommeAll && Number(totalEcran) === sommeAll, JSON.stringify(tg.slice(1)));
    const sommeGroupes = [...t.matchAll(/TOTAL GROUPE .*?\s(\d+)\s+([\d\s  ]+F)\s*$/gm)].reduce((s, m) => [s[0] + Number(m[1]), s[1] + num(m[2])], [0, 0]);
    ok('Somme des totaux de groupe = total général', sommeGroupes[0] === Number(tg[2]) && sommeGroupes[1] === num(tg[3] || ''), JSON.stringify(sommeGroupes));

    /* filtre organisme A : le recapitulatif suit les filtres de la liste */
    await V.choisir(p, L + ' #tiersPayantId', A.tp);
    await p.waitForTimeout(400);
    await p.waitForFunction((x) => { const c = Ext.ComponentQuery.query(x).find((y) => y.isVisible(true)); return c && !c.down('gridpanel').getStore().isLoading(); }, L, { timeout: 60000 });
    const r2 = await imprimer('recap-A');
    const t2 = r2.texte;
    const tg2 = (t2.match(/TOTAL GENERAL \((\d+) groupe\(s\), (\d+) bon\(s\)\) : ([\d\s  ]+F)/) || []);
    ok('Filtre organisme A : seul A figure (' + bA[0] + ' bons, ' + bA[1] + ' F)', JSON.stringify(ligneTp(t2, A.nom)) === JSON.stringify(bA) && t2.indexOf(B.nom) < 0 && t2.indexOf(Cc.nom) < 0
      && Number(tg2[1]) === 1 && Number(tg2[2]) === bA[0] && num(tg2[3] || '') === bA[1], JSON.stringify(tg2.slice(1)));

    ok('Bilan : rien n\'est écrit (factures, lignes, parts)', traces() === traces0, traces0 + ' → ' + traces());
    ok('Aucune erreur JavaScript', erreurs.length === 0, erreurs.join(' | '));
  } catch (err) {
    ok('Déroulé sans exception', false, err.stack);
  } finally {
    await sess.b.close().catch(() => {});
    C.nettoyer();
    exec("DELETE FROM t_groupe_tierspayant WHERE str_LIBELLE = '" + GROUPE + "'");
    ok('Nettoyage : groupe d\'essai retiré', q("SELECT COUNT(*) FROM t_groupe_tierspayant WHERE str_LIBELLE = '" + GROUPE + "'") === '0');
    process.exit(C.bilan() ? 1 : 0);
  }
})();
