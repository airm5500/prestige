/* PLAN DU 29/11, POINT 14 : Ordonnancier, « N° du registre » saisi par le pharmacien, proposé à la suite du dernier.
 *  - préparation par le vrai écran de vente : trois ventes closes avec médecin (parcours client puis médecin), produits
 *    sensibles variés : A (P1 x1), B (P2 x2), C (P1 x1 + P2 x3) ;
 *  - Ordonnancier > Registre, colonne « N° registre », clic sur la cellule :
 *      A : le numéro proposé est le plus grand du registre + 1 ; Entrée l'enregistre ;
 *      B : proposé = A + 1 ; on tape le numéro de A -> refus « déjà porté par la vente A », motif dans la barre et sur
 *          le champ, cellule rouverte, rien d'écrit ; on tape A + 5 -> enregistré ;
 *      C : proposé = A + 6 ; clic ailleurs -> rien d'écrit ; Échap -> rien d'écrit ;
 *      A : champ vidé + Entrée -> numéro retiré ; puis A ressaisi ;
 *  - rapprochement : grille = base = grille rechargée = PDF (colonne « N° reg. ») = Excel (« N° registre »), ligne par
 *    ligne ; C sans numéro partout ;
 *  - refus du serveur en direct : « 12a », « 0 », numéro pris, vente hors registre -> 400, rien d'écrit ;
 *  - bilan : exactement 2 lignes de registre pour ces ventes, aucune autre ; ventes, stocks, mouvements inchangés par
 *    la saisie ; aucune fenêtre surgissante ; ergonomie à 1280×600 (cellule et motif visibles) ; aucune erreur JS ;
 *  - tout est retiré à la fin. Lancement seul : node src/test/e2e/plan2911/test-p14-registre-ordonnancier.js
 */
const { chromium } = require('playwright-core');
const C = require('../ordonnancier/commun');

const J = { medecin: 'E2E-MED-P14', numOrdre: 'E2E-9014', nomMedecin: 'DOCTEUR ESSAI REGISTRE', client: 'E2E-P14-CLI', nomClient: 'ZZREGISTREPQ' };
const CAISSE = 'E2E-P14-CAISSE';
const P = C.articlesSimples(2);
const ventes = [];
let paramAvant = null, caisseOuverte = false;
const lire = (p, url) => p.evaluate(async (u) => { const r = await fetch(u, { credentials: 'same-origin' }); return r.json(); }, url);
const envoyer = (p, id, numero) => p.evaluate(async ([v, n]) => { const r = await fetch('../api/v1/ventestats/ventesordonnanciers/' + encodeURIComponent(v) + '/registre',
  { method: 'PUT', credentials: 'same-origin', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ numero: n }) });
  return { statut: r.status, corps: await r.json().catch(() => ({})) }; }, [id, numero]);
const enBase = (id) => C.q("SELECT IFNULL((SELECT int_NUMERO FROM t_ordonnancier_registre WHERE lg_PREENREGISTREMENT_ID = '" + id + "'), '')");
const plusGrand = () => Number(C.q('SELECT IFNULL(MAX(int_NUMERO), 0) FROM t_ordonnancier_registre'));

function nettoyer() {
  try { C.q("DELETE FROM t_ordonnancier_registre WHERE lg_PREENREGISTREMENT_ID IN ('" + (ventes.join("','") || '-') + "')"); } catch (e) { /* table absente sur l'ancien code */ }
  try { C.retirerVentes(ventes); } catch (e) { console.log('Retrait des ventes incomplet : ' + String(e.message).split('\n').pop()); }
  C.purgerClientEtMedecin(J);
  P.forEach(C.remettreArticle);
  if (paramAvant !== null) { C.remettreParametre(paramAvant); }
  if (caisseOuverte) { C.fermerCaisse(CAISSE); }
}

(async () => {
  C.ok('Jeu d\'essai : deux articles simples distincts', P.length === 2 && P[0].cip !== P[1].cip, P.map((a) => a.cip).join(','));
  P.forEach((a) => C.poserDrapeaux(a, false, true, null));
  paramAvant = C.parametreOrdonnancier('1');
  C.poserClientEtMedecin(J);
  caisseOuverte = C.ouvrirCaisse(CAISSE);
  const b = await C.ENV_E2E.lancer(chromium);
  const ctx = await b.newContext({ viewport: { width: 1600, height: 900 } });
  await ctx.route(/\/api\/v1\/vente\/ticket\//, (r) => r.abort());
  const p = await ctx.newPage();
  const erreurs = []; p.on('pageerror', (e) => erreurs.push(e.message));
  try {
    await C.vues.connexion(p, C.ENV_E2E.LOGIN, 'e2etest');

    /* 1. trois ventes closes avec medecin, par l'ecran de vente */
    const jeu = [[[P[0], 1]], [[P[1], 2]], [[P[0], 1], [P[1], 3]]];
    for (const lignes of jeu) {
      await C.nouvelleVente(p);
      for (const [a] of lignes) { await C.taperArticle(p, a.cip); }
      const id = await C.venteCourante(p);
      ventes.push(id);
      for (const [a, n] of lignes) { if (n !== 1) { await C.saisirQuantite(p, a.cip, n); } }
      const refus = await C.terminer(p);
      const r = refus.ok ? { clientOk: true, medecinOk: true } : await C.rattacherClientEtMedecin(p, J, id);
      const fin = refus.ok ? refus : await C.terminer(p);
      C.ok('Vente close avec médecin (' + lignes.map(([a, n]) => a.cip + ' x' + n).join(' + ') + ')', r.medecinOk && fin.ok
        && C.q("SELECT CONCAT(str_STATUT, '|', IFNULL(medecin_id, '')) FROM t_preenregistrement WHERE lg_PREENREGISTREMENT_ID = '" + id + "'") === 'is_Closed|' + J.medecin, fin.msg);
    }
    const [A, B, Cv] = ventes;
    const ref = (id) => C.q("SELECT str_REF FROM t_preenregistrement WHERE lg_PREENREGISTREMENT_ID = '" + id + "'");
    const refs = { [A]: ref(A), [B]: ref(B), [Cv]: ref(Cv) };
    const empreinteVentes = () => C.q("SELECT GROUP_CONCAT(CONCAT_WS('|', lg_PREENREGISTREMENT_ID, str_STATUT, int_PRICE, int_CUST_PART, dt_UPDATED, IFNULL(medecin_id, '')) ORDER BY lg_PREENREGISTREMENT_ID)"
      + " FROM t_preenregistrement WHERE lg_PREENREGISTREMENT_ID IN ('" + ventes.join("','") + "')")
      + '#' + P.map((a) => C.stock(a.id)).join('/') + '#' + C.q("SELECT COUNT(*) FROM mvttransaction WHERE vente_id IN ('" + ventes.join("','") + "') OR pkey IN ('" + ventes.join("','") + "')");
    const traceAvant = empreinteVentes();
    let registreTotalAvant = null;
    try { registreTotalAvant = Number(C.q('SELECT COUNT(*) FROM t_ordonnancier_registre')); } catch (e) { /* ancien code : table absente */ }

    /* 2. le registre, a 1280 x 600 */
    await p.setViewportSize({ width: 1280, height: 600 });
    await C.ouvrirOnglet(p, 'Registre', 'grilleRegistre');
    const chercher = async () => { const rep = p.waitForResponse((x) => /ventesordonnanciers\?/.test(x.url()), { timeout: 60000 });
      await C.vues.cliquer(p, 'ordonnancier #rechercher'); await rep; await p.waitForTimeout(1200); };
    await chercher();
    const colonne = await p.evaluate(() => { const c = Ext.ComponentQuery.query('ordonnancier #grilleRegistre #colonneRegistre')[0];
      return c ? c.text : null; });
    C.ok('Registre : colonne « N° registre »', !!colonne && /registre/i.test(colonne), colonne);
    const cellule = (id) => p.evaluate((v) => { const g = Ext.ComponentQuery.query('ordonnancier #grilleRegistre')[0];
      const r = g.getStore().findRecord('lgPREENREGISTREMENTID', v, 0, false, true, true); const c = g.getView().getCell(r, g.down('#colonneRegistre'));
      c.dom.id = c.dom.id || 'e2e-reg-' + v; return c.dom.id; }, id);
    const champ = () => p.evaluate(() => { const f = Ext.ComponentQuery.query('#saisieNumeroRegistre')[0];
      if (!f || !f.isVisible()) { return null; } const b = f.inputEl.dom.getBoundingClientRect();
      return { v: f.getValue(), erreur: f.getActiveError ? f.getActiveError() : '', visible: b.bottom <= window.innerHeight && b.right <= window.innerWidth && b.top >= 0 }; });
    const etat = () => p.evaluate(() => { const t = Ext.ComponentQuery.query('ordonnancier #etatRegistre')[0]; const b = t.el.dom.getBoundingClientRect();
      return { t: t.el.dom.textContent, visible: b.bottom <= window.innerHeight && b.width > 0 }; });
    const ouvrir = async (id) => { await p.click('#' + await cellule(id)); await p.waitForTimeout(500); return champ(); };
    const valider = async (texte) => {
      if (texte !== undefined) { await p.keyboard.press('Control+A'); if (texte === '') { await p.keyboard.press('Backspace'); } else { await p.keyboard.type(texte, { delay: 30 }); } }
      const rep = p.waitForResponse((x) => /ventesordonnanciers\/[^/?]+\/registre/.test(x.url()), { timeout: 30000 });
      await p.keyboard.press('Enter');
      const r = await rep;
      await p.waitForTimeout(800);
      return r.status();
    };
    const N0 = plusGrand() + 1;

    /* A : propose = plus grand + 1, Entree */
    let f = await ouvrir(A);
    C.ok('A : le numéro proposé est le suivant du registre (' + N0 + '), champ visible à 1280×600', f && f.v === String(N0) && f.visible, JSON.stringify(f));
    let st = await valider();
    C.ok('A : Entrée enregistre ' + N0 + ' (base, cellule, message vert)', st === 200 && enBase(A) === String(N0)
      && (await etat()).t.indexOf('N° ' + N0 + ' enregistré') >= 0, st + ' ' + enBase(A) + ' ' + (await etat()).t);

    /* B : propose = N0 + 1 ; doublon refuse ; puis numero libre */
    f = await ouvrir(B);
    C.ok('B : proposé ' + (N0 + 1), f && f.v === String(N0 + 1), JSON.stringify(f));
    st = await valider(String(N0));
    f = await champ();
    const e = await etat();
    const attenduRefus = 'N° ' + N0 + ' déjà porté par la vente ' + refs[A] + '.';
    C.ok('B : ' + N0 + ' refusé (400), motif « ' + attenduRefus + ' » dans la barre, visible ; rien d\'écrit', st === 400 && e.t === attenduRefus && e.visible && enBase(B) === '', st + ' ' + JSON.stringify(e) + ' base=' + enBase(B));
    C.ok('B : la cellule se rouvre avec la saisie refusée et le motif sur le champ', f && f.v === String(N0) && f.erreur.indexOf('déjà porté') >= 0, JSON.stringify(f));
    st = await valider(String(N0 + 5));
    C.ok('B : ' + (N0 + 5) + ' enregistré', st === 200 && enBase(B) === String(N0 + 5), st + ' ' + enBase(B));

    /* C : propose = plus grand + 1 ; clic ailleurs, puis Echap : rien */
    f = await ouvrir(Cv);
    C.ok('C : proposé ' + (N0 + 6) + ' (plus grand + 1)', f && f.v === String(N0 + 6), JSON.stringify(f));
    let requetes = 0; const compter = (r) => { if (/\/registre$/.test(r.url()) && r.method() === 'PUT') { requetes++; } };
    p.on('request', compter);
    await p.click('#' + await p.evaluate(() => Ext.ComponentQuery.query('ordonnancier #etatRegistre')[0].el.dom.id));
    await p.waitForTimeout(800);
    C.ok('C : clic ailleurs, rien d\'enregistré, cellule vide', requetes === 0 && enBase(Cv) === '' && await p.evaluate((v) => Ext.ComponentQuery.query('ordonnancier #grilleRegistre')[0]
      .getStore().findRecord('lgPREENREGISTREMENTID', v, 0, false, true, true).get('numeroRegistre') === null, Cv), requetes + ' ' + enBase(Cv));
    await ouvrir(Cv);
    await p.keyboard.press('Escape');
    await p.waitForTimeout(600);
    C.ok('C : Échap, rien d\'enregistré', requetes === 0 && enBase(Cv) === '', requetes);
    p.off('request', compter);

    /* A : retire puis ressaisi */
    await ouvrir(A);
    st = await valider('');
    C.ok('A : champ vidé + Entrée, numéro retiré (base vide, message)', st === 200 && enBase(A) === '' && /retiré/.test((await etat()).t), st + ' ' + enBase(A));
    f = await ouvrir(A);
    C.ok('A : après retrait, proposé ' + (N0 + 6), f && f.v === String(N0 + 6), JSON.stringify(f));
    st = await valider(String(N0));
    C.ok('A : ' + N0 + ' ressaisi (libéré par le retrait)', st === 200 && enBase(A) === String(N0), st + ' ' + enBase(A));

    /* 3. refus du serveur, en direct */
    const r1 = await envoyer(p, Cv, '12a'), r2 = await envoyer(p, Cv, '0'), r3 = await envoyer(p, Cv, String(N0 + 5));
    const horsRegistre = C.q("SELECT lg_PREENREGISTREMENT_ID FROM t_preenregistrement WHERE str_STATUT = 'is_Closed' AND medecin_id IS NULL ORDER BY dt_UPDATED DESC LIMIT 1");
    const r4 = await envoyer(p, horsRegistre || 'aucune', String(N0 + 50));
    C.ok('Serveur : « 12a », « 0 », numéro de B, vente sans médecin -> 400 avec motif, rien d\'écrit',
      [r1, r2, r3, r4].every((x) => x.statut === 400 && x.corps.success === false && !!x.corps.msg) && enBase(Cv) === ''
      && C.q("SELECT COUNT(*) FROM t_ordonnancier_registre WHERE int_NUMERO = " + (N0 + 50)) === '0', JSON.stringify([r1, r2, r3, r4].map((x) => x.statut + ' ' + x.corps.msg)));

    /* 4. rapprochement : grille, grille rechargee, base, PDF, Excel */
    const attendu = { [A]: String(N0), [B]: String(N0 + 5), [Cv]: '' };
    const grille = () => p.evaluate((ids) => { const s = Ext.ComponentQuery.query('ordonnancier #grilleRegistre')[0].getStore();
      return ids.map((v) => { const r = s.findRecord('lgPREENREGISTREMENTID', v, 0, false, true, true); const n = r ? r.get('numeroRegistre') : 'absente'; return n === null ? '' : String(n); }); }, ventes);
    const ecran = await grille();
    const textesCellules = await p.evaluate((ids) => { const g = Ext.ComponentQuery.query('ordonnancier #grilleRegistre')[0];
      return ids.map((v) => g.getView().getCell(g.getStore().findRecord('lgPREENREGISTREMENTID', v, 0, false, true, true), g.down('#colonneRegistre')).dom.textContent.replace(/ /g, ' ').trim()); }, ventes);
    await chercher();
    const recharge = await grille();
    const base = ventes.map(enBase);
    const vu = ventes.map((v) => attendu[v]);
    C.ok('Rapprochement : cellules affichées = store = grille rechargée = base = attendu (A ' + N0 + ', B ' + (N0 + 5) + ', C vide)',
      JSON.stringify(ecran) === JSON.stringify(vu) && JSON.stringify(textesCellules) === JSON.stringify(vu) && JSON.stringify(recharge) === JSON.stringify(vu) && JSON.stringify(base) === JSON.stringify(vu),
      JSON.stringify({ ecran, textesCellules, recharge, base }));
    const jour = new Date().toISOString().slice(0, 10);
    const filtre = 'dtStart=' + jour + '&dtEnd=' + jour + '&medecinId=' + J.medecin + '&query=';
    const service = await lire(p, '../api/v1/ventestats/ventesordonnanciers?' + filtre + '&start=0&limit=500');
    C.ok('Service du registre = base', ventes.every((v) => { const d = (service.data || []).find((x) => x.lgPREENREGISTREMENTID === v);
      return d && String(d.numeroRegistre === undefined || d.numeroRegistre === null ? '' : d.numeroRegistre) === attendu[v]; }), JSON.stringify((service.data || []).map((x) => x.numeroRegistre)));

    /* PDF par le bouton « Imprimer » de l'ecran */
    const pdfRep = p.waitForResponse((x) => /ventesordonnanciers\/pdf/.test(x.url()), { timeout: 60000 });
    const ouverture = ctx.waitForEvent('page', { timeout: 60000 }).catch(() => null);
    await C.vues.cliquer(p, 'ordonnancier #imprimer');
    const pdf = await (await pdfRep).json();
    const onglet = await ouverture; if (onglet) { await onglet.close().catch(() => {}); }
    C.ok('Imprimer : l\'édition aboutit', pdf.success === true && !!pdf.url, JSON.stringify(pdf));
    const texte = C.textePdf(require('../support/editions').fichierEdition(pdf.url));
    const lignesPdf = texte.split('\n');
    const pdfOk = ventes.every((v) => { const ls = lignesPdf.filter((l) => l.indexOf(refs[v]) >= 0);
      const nb = v === Cv ? 2 : 1;
      return ls.length === nb && ls.every((l) => attendu[v] ? new RegExp('^\\s*' + attendu[v] + '\\s+\\d{2}/\\d{2}/\\d{4}').test(l) : /^\s*\d{2}\/\d{2}\/\d{4}/.test(l)); });
    C.ok('PDF : en-tête « N° reg. » ; chaque ligne de A et B commence par son numéro, les deux lignes de C n\'en ont pas', /N° reg\./.test(texte) && pdfOk,
      lignesPdf.filter((l) => ventes.some((v) => l.indexOf(refs[v]) >= 0)).join(' // '));

    /* Excel : meme adresse et memes filtres que le bouton « Exporter » (le telechargement est lu par fetch) */
    const xls = await C.telecharger(p, '../api/v1/ventestats/ventesordonnanciers/excel?' + filtre, 'registre-p14.xls');
    const lx = C.lignesXls(xls.chemin);
    const entete = lx.find((l) => l.indexOf('N° registre') >= 0) || [];
    const cReg = entete.indexOf('N° registre'), cRef = entete.indexOf('Référence');
    const xlsOk = cReg === 0 && cRef > 0 && ventes.every((v) => { const ls = lx.filter((l) => String(l[cRef]) === refs[v]);
      return ls.length === (v === Cv ? 2 : 1) && ls.every((l) => String(l[cReg] === undefined || l[cReg] === null ? '' : l[cReg]).trim() === attendu[v]); });
    C.ok('Excel : première colonne « N° registre », valeur de chaque ligne = base (C vide sur ses deux lignes)', xlsOk, entete.join(' | '));

    /* 5. bilan */
    C.ok('Bilan : exactement 2 lignes de registre pour ces ventes (A et B), aucune autre ajoutée',
      C.q("SELECT COUNT(*) FROM t_ordonnancier_registre WHERE lg_PREENREGISTREMENT_ID IN ('" + ventes.join("','") + "')") === '2'
      && Number(C.q('SELECT COUNT(*) FROM t_ordonnancier_registre')) === registreTotalAvant + 2);
    C.ok('Bilan : la saisie du registre ne touche ni aux ventes, ni aux stocks, ni aux mouvements', empreinteVentes() === traceAvant);
    C.ok('Aucune fenêtre surgissante', await p.evaluate(() => !Ext.ComponentQuery.query('messagebox').some((m) => m.isVisible())));
    C.ok('Aucune erreur JavaScript', erreurs.length === 0, erreurs.join(' | '));
  } catch (x) {
    await p.screenshot({ path: C.ENV_E2E.TMP + '/p14-registre-echec.png' }).catch(() => {});
    C.ok('Parcours sans exception', false, x.stack + ' ' + erreurs.join(' | '));
  } finally {
    await b.close();
    nettoyer();
    let reste = '0';
    try { reste = C.q("SELECT COUNT(*) FROM t_ordonnancier_registre WHERE lg_PREENREGISTREMENT_ID IN ('" + (ventes.join("','") || '-') + "')"); } catch (e) { /* table absente */ }
    C.ok('Données d\'essai retirées : ventes, numéros, client, médecin, drapeaux, paramètre', reste === '0'
      && C.q("SELECT COUNT(*) FROM t_preenregistrement WHERE lg_PREENREGISTREMENT_ID IN ('" + (ventes.join("','") || '-') + "')") === '0'
      && C.q("SELECT COUNT(*) FROM medecin WHERE id = '" + J.medecin + "'") === '0');
  }
  process.exit(C.bilan() ? 1 : 0);
})();
