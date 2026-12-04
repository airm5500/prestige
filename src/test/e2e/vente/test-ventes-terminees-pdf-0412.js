/* « VENTE TERMINEES » : EDITION PDF DE LA LISTE, CLIENT COMPRIS (demande du 04/12).
 *
 * Jeu d'essai, par l'API de l'ecran de vente, quatre ventes du jour aux montants differents :
 *   V0 : comptant, 1 article, sans client ; V1 : comptant, 2 articles, client court ;
 *   V2 : comptant, 3 articles, client au nom long avec « & » et « < > » ; V3 : assurance (70 %), client assure.
 * Ecran ouvert par le menu (SERVICE CLIENT -> Vente terminees), periode du jour, bouton « Imprimer en PDF ».
 * BOUTON : pendant la preparation il affiche « PDF en préparation… » et est grise ; un second clic ne lance pas une
 *   seconde edition ; il revient ensuite a « Imprimer en PDF ». Aucune fenetre de message.
 * DELAI : PDF ouvert en moins de PDF_MAX_MS apres le clic.
 * RAPPROCHEMENT : chaque vente d'essai a sa ligne dans le PDF, dans l'ordre des colonnes : reference, type
 *   (COMPTANT / ASSURANCE comme l'ecran), client (= base = ecran ; rien pour V0), montant (= base) ;
 *   nombre de ventes du PDF = total de la liste a l'ecran = lignes de l'export Excel ; total des montants du PDF =
 *   somme de la colonne « Montant » de l'export Excel. Le PDF reprend donc les filtres de l'ecran.
 * ERGONOMIE de l'ecran complet a 1280 x 600, 1366 x 768 et 1920 x 1080 : « Exporter en Excel » et « Imprimer en PDF »
 *   entiers, dans la fenetre, non recouverts (ce sont eux qui recoivent le clic), dans la barre ; pas de defilement
 *   horizontal du tableau ; boutons de pagination du bas visibles et non recouverts.
 * Jeu d'essai retire par A.nettoyer() (ventes, clients ZZAUDIT, tiers-payant, stock, caisse).
 *   BASE=http://localhost:15090/prestige node src/test/e2e/vente/test-ventes-terminees-pdf-0412.js
 */
const A = require('../audits/commun');
const L = require('../ligne-comptant/commun');
const V = require('../outils/vues');
const { ok, q } = A;
const fs = require('fs');
const os = require('os');
const path = require('path');
const { execFileSync } = require('child_process');

const PDF_MAX_MS = 10000;
const libelle = (composant, defaut) => q(`SELECT str_DESCRIPTION FROM t_sous_menu WHERE str_COMPOSANT = '${composant}' AND str_Status = 'enable' LIMIT 1`) || defaut;
const nomEnBase = (venteId) => q(`SELECT IFNULL(CONCAT(c.str_FIRST_NAME, ' ', c.str_LAST_NAME), '') FROM t_preenregistrement p LEFT JOIN t_client c ON c.lg_CLIENT_ID = p.lg_CLIENT_ID`
  + ` WHERE p.lg_PREENREGISTREMENT_ID = '${venteId}'`).trim();
const jour = (decalage) => q(`SELECT DATE_FORMAT(CURDATE() - INTERVAL ${decalage} DAY, '%d/%m/%Y')`);
const serre = (t) => String(t || '').replace(/[\s  ]+/g, '');

const cliquable = (p, requete) => p.evaluate((r) => {
  const c = Ext.ComponentQuery.query(r).find((x) => x.isVisible(true));
  if (!c) { return { present: false }; }
  const b = c.el.dom.getBoundingClientRect(), x = b.left + b.width / 2, y = b.top + b.height / 2;
  const dessus = document.elementFromPoint(x, y);
  const barre = c.up('toolbar'), bb = barre ? barre.el.dom.getBoundingClientRect() : null;
  return { present: true, texte: c.getText ? c.getText() : '', dansFenetre: b.top >= 0 && b.bottom <= window.innerHeight && b.left >= 0 && b.right <= window.innerWidth,
    nonRecouvert: !!dessus && c.el.dom.contains(dessus), dansBarre: !bb || (b.left >= bb.left - 1 && b.right <= bb.right + 1), largeur: Math.round(b.width), actif: !c.isDisabled() };
}, requete);
const attendreChargement = (p) => p.waitForFunction(() => { const g = Ext.ComponentQuery.query('ventemanager gridpanel').find((x) => x.isVisible(true));
  return g && !g.getStore().isLoading(); }, null, { timeout: 60000 });
const pdfTexte = async (p, url) => {
  const pdf = await p.evaluate(async (u) => { const r = await fetch(u); const a = new Uint8Array(await r.arrayBuffer()); let s = '';
    for (let i = 0; i < a.length; i++) { s += String.fromCharCode(a[i]); } return { type: r.headers.get('content-type'), b64: btoa(s) }; }, url);
  const f = path.join(os.tmpdir(), A.MARQUE + '-ventes-terminees.pdf');
  let octets = Buffer.from(pdf.b64, 'base64'), type = pdf.type, source = 'servi';
  /* domaine d'essai secondaire : la configuration du poste fait ecrire les editions dans le dossier du domaine
     principal (E2E_DOSSIER_PDF), que ce domaine ne sert pas (404, l'ordonnancier aussi) ; le fichier est alors relu
     la ou l'application l'a ecrit */
  if (!/pdf/.test(type || '') && process.env.E2E_DOSSIER_PDF) {
    const ecrit = path.join(process.env.E2E_DOSSIER_PDF, decodeURIComponent(url.split('/').pop()));
    if (fs.existsSync(ecrit)) { octets = fs.readFileSync(ecrit); type = 'application/pdf'; source = 'dossier des éditions'; }
  }
  fs.writeFileSync(f, octets);
  const texte = execFileSync('pdftotext', ['-raw', f, '-'], { encoding: 'utf8' }).replace(/\r/g, '');
  fs.unlinkSync(f);
  return { type, texte, source };
};

(async () => {
  let sess = null;
  try {
    A.ouvrirCaisse();
    const P = [L.produitSimple(45), L.produitSimple(46)];
    sess = await A.connecter();
    const { p, api } = sess;
    await p.waitForFunction(() => { const n = Ext.ComponentQuery.query('navigation')[0];
      return n && n.getStore().getRootNode().childNodes.length > 0 && !n.getStore().isLoading(); }, null, { timeout: 120000 });
    const s = Date.now().toString().slice(-6);
    const clients = [];
    for (const [nom, prenom, tel] of [['ZZVP' + s, A.MARQUE + 'COURT', '0741' + s],
      ['ZZVP' + s + ' DE LA FONTAINE-MONTMORENCY & <FILS>', A.MARQUE + 'NOMTRESLONGPOURLACOLONNECLIENT', '0542' + s]]) {
      const r = await api('POST', '../api/v1/client/add/lambda', { strFIRSTNAME: nom, strLASTNAME: prenom, strADRESSE: tel, lgTYPECLIENTID: '6' });
      clients.push({ id: r.data && r.data.lgCLIENTID, nom: nom + ' ' + prenom });
    }
    ok('Précondition : deux clients standard d\'essai créés', clients.every((c) => !!c.id), JSON.stringify(clients.map((c) => c.id)));
    const TP = A.tiersPayant('VP0412', '1');
    const assure = await A.clientAssure(api, 'VP0412', [{ tp: TP, taux: 70 }]);
    const tps = [{ lien: assure.lien(TP), taux: 70, bon: 'ZZVP' + s }];
    const VC = A.venteComptant(api), VA = A.venteAssurance(api);
    const ventes = [];
    ventes.push({ cas: 'V0 sans client', id: await VC.vendre(P[0], 1), type: 'COMPTANT' });
    ventes.push({ cas: 'V1 client court', id: await VC.vendre(P[0], 2, { clientId: clients[0].id }), type: 'COMPTANT' });
    ventes.push({ cas: 'V2 client long', id: await VC.vendre(P[1], 3, { clientId: clients[1].id }), type: 'COMPTANT' });
    ventes.push({ cas: 'V3 assurance', id: (await VA.vendre(assure, tps, P[1], 1)).v, type: 'ASSURANCE' });
    ok('Jeu d\'essai : quatre ventes clôturées', ventes.every((v) => !!v.id), JSON.stringify(ventes.map((v) => v.id)));
    for (const v of ventes) {
      v.base = nomEnBase(v.id);
      v.ref = q(`SELECT str_REF FROM t_preenregistrement WHERE lg_PREENREGISTREMENT_ID = '${v.id}'`);
      v.montant = q(`SELECT CAST(int_PRICE AS SIGNED) FROM t_preenregistrement WHERE lg_PREENREGISTREMENT_ID = '${v.id}'`);
    }
    ok('Base : V0 sans client, V1, V2 et V3 avec le leur', ventes[0].base === '' && ventes[1].base === clients[0].nom && ventes[2].base === clients[1].nom
      && ventes[3].base === 'ESSAI ' + A.MARQUE + ' VP0412', JSON.stringify(ventes.map((v) => v.cas + ' = ' + v.base)));

    /* ecran par le menu, periode du jour */
    await p.setViewportSize({ width: 1280, height: 600 });
    await V.ouvrirMenu(p, 'SERVICE CLIENT', libelle('ventemanager', 'Vente terminées'));
    await p.waitForFunction(() => Ext.ComponentQuery.query('ventemanager').some((c) => c.isVisible(true)), null, { timeout: 60000 });
    await attendreChargement(p);
    await V.saisirPeriode(p, 'ventemanager #dtEnd', jour(0), jour(0));
    await V.cliquer(p, 'ventemanager #rechercher');
    await p.waitForTimeout(300);
    await attendreChargement(p);
    const ecran = await p.evaluate(() => { const g = Ext.ComponentQuery.query('ventemanager gridpanel').find((x) => x.isVisible(true));
      const lignes = {}; g.getStore().each((r) => { lignes[r.get('lgPREENREGISTREMENTID')] = Ext.String.trim(r.get('clientFullName') || ''); });
      return { total: g.getStore().getTotalCount(), lignes }; });
    ok('Écran : les quatre ventes affichées avec leur client (= base)', ventes.every((v) => ecran.lignes[v.id] === v.base),
      JSON.stringify(ventes.map((v) => v.cas + ' : ' + ecran.lignes[v.id])));

    /* ergonomie des boutons de la barre et du bas, aux trois tailles */
    for (const [lg, ht] of [[1280, 600], [1366, 768], [1920, 1080]]) {
      await p.setViewportSize({ width: lg, height: ht });
      await p.waitForTimeout(700);
      const t = `${lg}×${ht}`;
      const xls = await cliquable(p, 'ventemanager #exporterExcel');
      const pdf = await cliquable(p, 'ventemanager #imprimerPdf');
      ok(`${t} : « Exporter en Excel » et « Imprimer en PDF » entiers, dans la barre, non recouverts`, [xls, pdf].every((b) => b.present && b.dansFenetre && b.nonRecouvert && b.dansBarre && b.actif)
        && pdf.texte === 'Imprimer en PDF', JSON.stringify({ xls, pdf }));
      const mise = await p.evaluate(() => { const g = Ext.ComponentQuery.query('ventemanager gridpanel').find((x) => x.isVisible(true));
        const body = g.getView().getEl().dom; return body.scrollWidth - body.clientWidth; });
      const suivant = await cliquable(p, 'ventemanager pagingtoolbar #next');
      const rafraichir = await cliquable(p, 'ventemanager pagingtoolbar #refresh');
      ok(`${t} : tableau sans défilement horizontal, barre du bas visible et non recouverte`, mise <= 0 && suivant.present && suivant.dansFenetre && suivant.nonRecouvert
        && rafraichir.dansFenetre && rafraichir.nonRecouvert, JSON.stringify({ mise, suivant, rafraichir }));
    }
    await p.setViewportSize({ width: 1280, height: 600 });
    await p.waitForTimeout(500);

    /* bouton pendant la preparation : reponse retardee de 1,5 s, double clic */
    let editions = 0;
    p.on('request', (r) => { if (/\/api\/v1\/ventestats\/pdf/.test(r.url())) { editions++; } });
    await p.route(/\/api\/v1\/ventestats\/pdf/, async (route) => { await new Promise((r) => setTimeout(r, 1500)); await route.continue(); });
    const popup1 = p.waitForEvent('popup', { timeout: 60000 });
    popup1.catch(() => {});
    await V.cliquer(p, 'ventemanager #imprimerPdf');
    await p.waitForTimeout(150);
    const pendant = await p.evaluate(() => { const b = Ext.ComponentQuery.query('ventemanager #imprimerPdf')[0]; return { texte: b.getText(), grise: b.isDisabled() }; });
    await p.click('#' + await p.evaluate(() => Ext.ComponentQuery.query('ventemanager #imprimerPdf')[0].getId()), { force: true }).catch(() => {});
    const messages = await V.texteMessage(p);
    ok('Bouton pendant la préparation : « PDF en préparation… », grisé, aucune fenêtre de message', pendant.texte === 'PDF en préparation…' && pendant.grise && !messages,
      JSON.stringify({ pendant, messages }));
    const f1 = await popup1;
    await f1.close().catch(() => {});
    await p.waitForTimeout(500);
    const apres = await p.evaluate(() => { const b = Ext.ComponentQuery.query('ventemanager #imprimerPdf')[0]; return { texte: b.getText(), grise: b.isDisabled() }; });
    ok('Un second clic pendant la préparation ne lance pas une seconde édition ; le bouton revient', editions === 1 && apres.texte === 'Imprimer en PDF' && !apres.grise,
      JSON.stringify({ editions, apres }));
    await p.unroute(/\/api\/v1\/ventestats\/pdf/);

    /* delai et contenu */
    const t1 = Date.now();
    const popup = p.waitForEvent('popup', { timeout: 60000 });
    popup.catch(() => {});
    await V.cliquer(p, 'ventemanager #imprimerPdf');
    const fen = await popup;
    const urlPdf = fen.url();
    await fen.close().catch(() => {});
    const pdf = await pdfTexte(p, urlPdf);
    const ms = Date.now() - t1;
    ok('PDF ouvert en moins de ' + PDF_MAX_MS / 1000 + ' s', /pdf/.test(pdf.type || '') && ms < PDF_MAX_MS, ms + ' ms, ' + pdf.type + ' (' + pdf.source + ')');
    const plat = serre(pdf.texte);
    ok('PDF : titre et en-têtes (Client compris)', /VENTESTERMINEESDU/.test(plat) && /RéférenceTypeClientMontantDifféréDateVendeurCaissierPoste/.test(plat),
      plat.slice(0, 300));
    /* export Excel par le bouton de l'ecran : meme nombre de ventes, meme total */
    await p.evaluate(() => { Ext.ComponentQuery.query('ventemanager #exporterExcel')[0].btnEl.dom.setAttribute('data-e2e', 'xls'); });
    const [dl] = await Promise.all([p.waitForEvent('download', { timeout: 60000 }), p.click('[data-e2e=xls]')]);
    const xls = execFileSync('python3', ['-c', "import sys,xlrd;s=xlrd.open_workbook(sys.argv[1]).sheet_by_index(0);"
      + "print('\\n'.join('\\t'.join(str(c.value) for c in s.row(r)) for r in range(s.nrows)))", await dl.path()], { encoding: 'utf8' }).split(/\r?\n/);
    const iEnt = xls.findIndex((l) => l.indexOf('Reference') === 0);
    const ent = xls[iEnt].split('\t'), iMontant = ent.indexOf('Montant'), iDiff = ent.indexOf('Différé'), iDate = ent.indexOf('Date'), iHeure = ent.indexOf('Heure');
    const lignesXls = xls.slice(iEnt + 1).map((l) => l.split('\t')).filter((c) => c.length > iMontant && c[0] && !/^Liste tronqu/.test(c[0]));
    const entier = (x) => Math.round(Number(x) || 0);
    const totalXls = lignesXls.reduce((a, c) => a + entier(c[iMontant]), 0);
    const totalDiffXls = lignesXls.reduce((a, c) => a + entier(c[iDiff]), 0);
    /* chaque vente d'essai : reference, type, client, montant, puis differe et date de l'export Excel (le differe et la
       date fixent la fin du montant une fois les espaces retires) */
    for (const v of ventes) {
      const x = lignesXls.find((c) => c[0] === v.ref);
      const i = plat.indexOf(serre(v.ref) + serre(v.type));
      const attendu = serre(v.ref) + serre(v.type) + serre(v.base) + serre(v.montant) + (x ? entier(x[iDiff]) + serre(x[iDate] + x[iHeure]) : '?');
      ok(v.cas + ' : ligne du PDF = référence, type, client (= base = écran), montant (= base), différé et date (= Excel)', !!x && entier(x[iMontant]) === Number(v.montant)
        && i >= 0 && plat.indexOf(attendu) === i, JSON.stringify({ trouve: i >= 0 ? plat.slice(i, i + attendu.length + 10) : null, attendu }));
    }
    const mTotal = /TOTAL\((\d+)vente\(s\)\)/.exec(plat);
    /* le total des montants suit le nombre de ventes, puis vient celui du differe (chiffres colles une fois les espaces retires) */
    const apresTotal = mTotal ? plat.slice(mTotal.index + mTotal[0].length, mTotal.index + mTotal[0].length + 40) : '';
    ok('PDF : nombre de ventes = total de la liste à l\'écran = lignes de l\'export Excel', !!mTotal && Number(mTotal[1]) === ecran.total && lignesXls.length === ecran.total,
      JSON.stringify({ pdf: mTotal && mTotal[1], ecran: ecran.total, excel: lignesXls.length }));
    const totaux = String(totalXls) + String(totalDiffXls);
    ok('PDF : totaux du montant et du différé = sommes des colonnes de l\'export Excel', !!mTotal && apresTotal.indexOf(totaux) === 0 && !/\d/.test(apresTotal.charAt(totaux.length)),
      JSON.stringify({ pdf: apresTotal, excel: totaux }));
    ok('Aucune erreur JavaScript', sess.erreurs.length === 0, sess.erreurs.join(' | '));
  } catch (err) {
    ok('Déroulé sans exception', false, err.stack);
  } finally {
    if (sess) { await sess.b.close().catch(() => {}); }
    A.nettoyer();
    process.exit(A.bilan() ? 1 : 0);
  }
})();
