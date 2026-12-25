/* CAUTION CARNET DEDUCTIBLE OU INFORMATIVE (plan du 24/12, point 1).
 *
 * Par le menu GESTION DES TIERS-PAYANTS > Cautions, à 1280 × 600, sur des carnets d'essai (ZZAUDIT), caisse ouverte :
 *  A. ajout d'une caution informative et d'une déductible (type par défaut) ; type visible dans la liste ; mouvement de
 *     caisse et historique identiques pour les deux ;
 *  B. appel de l'API sans le nouveau champ (mobile, ancien poste) : déductible, puis second versement sans type ;
 *  C. second versement avec un autre type : refusé, rien en caisse ; avec le même type : ajouté ;
 *  D. filtre Toutes / Déductibles / Informatives : liste, total de pagination et PDF = base ; type lu dans les trois ;
 *  E. vente sur le compte informatif = vente sur un compte sans caution (net, parts, encours, plafond, statut de la
 *     ligne, facturable), caution intacte, annulation comprise ; vente déductible : prise sur la caution ;
 *  F. changement de type dans l'icône (deux clics), refusé par l'écran et par le serveur dès qu'une vente est prise ;
 *  G. vente en attente calculée avant le changement de type : clôture refusée sans écriture, puis acceptée une fois le
 *     net recalculé, comme sans caution ;
 *  J. versements et ventes simultanés sur la même caution : rien de perdu ;
 *  H. rappel de caution de l'écran de vente : les déductibles seules ;
 *  I. ajustement et suppression d'une informative : mouvements de caisse comme aujourd'hui ; bilan des mouvements.
 * Les données d'essai sont retirées à la fin, même en cas d'échec.
 */
const { execFileSync } = require('child_process');
const fs = require('fs');
const path = require('path');
const { fichierEdition } = require('../support/editions');
const C = require('../audits/commun');
const { ouvrirEcran } = require('../outils/vues');
const { ok, q, ENV_E2E } = C;

const TPS = [];
const ids = () => TPS.map((x) => "'" + x + "'").join(',') || "''";
function retirerCautions() {
  C.exec('UPDATE t_preenregistrement SET caution_id = NULL WHERE caution_id IN (SELECT id FROM caution WHERE tiersPayant_id IN (' + ids() + '));'
    + ' DELETE FROM caution_historique WHERE caution_id IN (SELECT id FROM caution WHERE tiersPayant_id IN (' + ids() + '));'
    + ' DELETE FROM caution WHERE tiersPayant_id IN (' + ids() + ')');
}
const caution = (tp) => q("SELECT CONCAT_WS('/', montant, conso, deductible) FROM caution WHERE tiersPayant_id = '" + tp + "'");
const historique = (tp) => q("SELECT IFNULL(GROUP_CONCAT(h.montant ORDER BY h.montant), '') FROM caution_historique h JOIN caution c ON c.id = h.caution_id WHERE c.tiersPayant_id = '" + tp + "'");
/* mouvements de caisse « caution » du compte de test depuis le début : somme signée et nombre */
const caisse = () => q("SELECT CONCAT(COUNT(*), '/', ROUND(IFNULL(SUM(int_AMOUNT), 0))) FROM t_mvt_caisse WHERE lg_TYPE_MVT_CAISSE_ID = '10' AND lg_USER_ID = '" + C.ADMIN + "' AND dt_CREATED >= '" + C.DEBUT + "'");

let versements = 7;
(async () => {
  const nbAvant = Number(q('SELECT COUNT(*) FROM caution'));
  C.ouvrirCaisse();
  const P = C.produit(9, 200), P2 = C.produit(12, 200); /* deux produits : le contrôle de version du stock ne joue pas */
  /* plafond de vente identique pour le compte sans caution et l'informatif : il s'applique de la même façon */
  const SANS = C.tiersPayant('CT0', '2'), INFO = C.tiersPayant('CT1', '2'), DED = C.tiersPayant('CT2', '2'),
    API = C.tiersPayant('CT3', '2'), ATT = C.tiersPayant('CT4', '2');
  TPS.push(SANS, INFO, DED, API, ATT);
  const s = await C.connecter();
  const { p, api } = s;
  const ctx = p.context();
  const dialogues = []; p.on('dialog', (d) => { dialogues.push(d.message()); d.dismiss().catch(() => {}); });
  await p.setViewportSize({ width: 1280, height: 600 });
  const grille = () => p.evaluate(() => { const g = Ext.ComponentQuery.query('cautiontierspayant grid')[0]; const st = g.getStore();
    return { total: st.getTotalCount(), lignes: st.getRange().map((r) => [r.get('tiersPayantName'), r.get('typeLibelle'), r.get('montant'), r.get('conso')]),
      barre: (g.down('pagingtoolbar').getEl().dom.textContent || ''), texte: g.getView().getEl().dom.textContent }; });
  const attendreListe = () => p.waitForFunction(() => { const g = Ext.ComponentQuery.query('cautiontierspayant grid')[0]; return g && !g.getStore().isLoading(); }, null, { timeout: 30000 });
  /* choix au clic dans la liste d'un combo visible */
  const choisirType = async (texte) => {
    await Promise.all([p.waitForResponse((r) => /v1\/cautions\?/.test(r.url()), { timeout: 20000 }), (async () => {
      const id = await p.evaluate(() => Ext.ComponentQuery.query('cautiontierspayant #typeCaution')[0].getId());
      await p.click('#' + id + ' .x-form-trigger');
      await p.locator('.x-boundlist-item:visible').getByText(texte, { exact: true }).click();
    })()]);
    await attendreListe(); await p.waitForTimeout(300);
  };
  const ajouter = async (tp, montant, type) => {
    await p.locator('.x-panel:visible').getByText('Ajouter', { exact: true }).first().click();
    await p.locator('.x-window:visible input[name="tiersPayantId"]').waitFor({ timeout: 15000 });
    await p.waitForTimeout(600); /* la fenetre donne le focus a son premier champ apres son ouverture */
    await p.locator('.x-window:visible input[name="tiersPayantId"]').click();
    await p.locator('.x-window:visible input[name="tiersPayantId"]').pressSequentially(tp, { delay: 20 });
    await p.locator('.x-boundlist-item:visible').getByText(tp, { exact: true }).first().click({ timeout: 20000 });
    await p.locator('.x-window:visible input[name="montant"]').fill(String(montant));
    if (type) {
      const champ = p.locator('.x-window:visible input[name="deductible"]');
      await champ.click();
      await p.locator('.x-boundlist-item:visible').filter({ hasText: type }).first().click();
    }
    const bas = await p.evaluate(() => { const w = Ext.ComponentQuery.query('cautionAddForm').filter((x) => x.isVisible())[0].getEl().dom;
      const b = w.querySelector('.x-toolbar-footer').getBoundingClientRect(), m = w.querySelector('input[name=deductible]');
      return { bouton: Math.round(b.bottom), type: m ? Math.round(m.getBoundingClientRect().bottom) : null, pied: Math.round(b.top) }; });
    const [r] = await Promise.all([p.waitForResponse((x) => /v1\/cautions$/.test(x.url()) && x.request().method() === 'POST', { timeout: 30000 }),
      p.locator('.x-window:visible').getByText('Enregistrer', { exact: true }).click()]);
    const j = await r.json();
    const boite = p.locator('.x-message-box:visible');
    await boite.waitFor({ timeout: 15000 });
    const texte = await boite.innerText();
    /* jamais d'impression réelle : « Annuler » à la question du ticket, « OK » au message de refus */
    await boite.locator('.x-btn:visible').last().click();
    await attendreListe(); await p.waitForTimeout(400);
    return { j, texte, bas };
  };
  /* un numéro de bon neuf par vente : Prestige refuse un bon déjà utilisé */
  let noBon = 0;
  const bon = (tps) => { noBon++; return tps.map((t) => Object.assign({}, t, { bon: t.bon + '-' + noBon })); };
  const cliquerType = async (tp, confirmer) => {
    const id = await p.evaluate((n) => { const g = Ext.ComponentQuery.query('cautiontierspayant grid')[0];
      const rec = g.getStore().getRange().filter((r) => r.get('tiersPayantName') === n)[0]; if (!rec) { return null; }
      const img = Array.from(g.getView().getNode(rec).querySelectorAll('.x-action-col-icon')).filter((x) => /Rendre|Type fig/.test(x.getAttribute('data-qtip') || ''))[0];
      if (!img) { return null; } img.id = 'e2e-type-' + n; return { id: img.id, tip: img.getAttribute('data-qtip'), fige: /act-verrou/.test(img.className) }; }, tp);
    if (!id) { throw new Error('icône de type introuvable pour ' + tp); }
    await p.click('#' + id.id, { force: true });
    const conf = p.locator('.prestige-confirmer-icone');
    const vue = await conf.waitFor({ timeout: 1500 }).then(() => true).catch(() => false);
    const texte = vue ? await conf.innerText() : '';
    if (vue && confirmer) {
      await p.waitForTimeout(600);
      await Promise.all([p.waitForResponse((r) => /\/type$/.test(r.url()), { timeout: 20000 }), conf.click()]);
      await p.waitForTimeout(500); await attendreListe();
    }
    return Object.assign(id, { vue, texte });
  };
  const imprimer = async () => {
    const [r] = await Promise.all([p.waitForResponse((x) => /v1\/cautions\/print/.test(x.url()), { timeout: 60000 }),
      p.locator('.x-panel:visible').getByText('Imprimer', { exact: true }).first().click()]);
    const j = await r.json();
    /* fichier relu sur le disque : hors du domaine principal, l'edition est ecrite dans le dossier configure du poste */
    const corps = fs.readFileSync(fichierEdition(j.msg));
    const f = path.join(ENV_E2E.TMP, 'e2e-cautions-' + process.pid + '.pdf'); fs.writeFileSync(f, corps);
    const texte = execFileSync('pdftotext', ['-layout', '-enc', 'UTF-8', f, '-'], { encoding: 'utf8' }); fs.unlinkSync(f);
    await p.waitForTimeout(400);
    for (const pg of ctx.pages()) { if (pg !== p) { await pg.close().catch(() => {}); } }
    return texte;
  };
  try {
    await ouvrirEcran(p, 'GESTION DES TIERS-PAYANTS', 'Cautions', 'cautiontierspayant');
    await p.waitForFunction(() => Ext.ComponentQuery.query('cautiontierspayant grid')[0], null, { timeout: 60000 });
    await attendreListe();

    /* A */
    const a1 = await ajouter(INFO, 10000, 'Informative');
    ok('A. caution informative de 10 000 ajoutée : base, historique, un mouvement de caisse de 10 000',
      a1.j.success && caution(INFO) === '10000/0/0' && historique(INFO) === '10000' && caisse() === '1/10000', [caution(INFO), historique(INFO), caisse()]);
    ok('A. fenêtre d\'ajout : le type est visible au-dessus des boutons, tout tient à 1280 × 600', a1.bas.type && a1.bas.type < a1.bas.pied && a1.bas.bouton <= 600, JSON.stringify(a1.bas));
    const a2 = await ajouter(DED, 20000, null);
    ok('A. sans toucher au type : déductible de 20 000, même mouvement de caisse', a2.j.success && caution(DED) === '20000/0/1' && caisse() === '2/30000', [caution(DED), caisse()]);
    let g = await grille();
    const type = (n) => (g.lignes.filter((l) => l[0] === n)[0] || [])[1];
    ok('A. type affiché dans la liste', type(INFO) === 'Informative' && type(DED) === 'Déductible' && /Informative/.test(g.texte), JSON.stringify(g.lignes));

    /* B */
    const b1 = await api('POST', '../api/v1/cautions', { tiersPayantId: API, montant: 7000 });
    const b2 = await api('POST', '../api/v1/cautions', { tiersPayantId: INFO, montant: 1500 });
    ok('B. API sans le champ : nouvelle caution déductible ; versement sans type sur l\'informative : ajouté, type gardé',
      b1.success && b2.success && caution(API) === '7000/0/1' && caution(INFO) === '11500/0/0' && caisse() === '4/38500', [caution(API), caution(INFO), caisse()]);

    /* C */
    const c1 = await ajouter(INFO, 3000, 'Déductible');
    ok('C. second versement déductible sur l\'informative : refusé avec la raison, rien en base ni en caisse',
      c1.j.success === false && /déjà une caution informative/.test(c1.texte) && caution(INFO) === '11500/0/0' && caisse() === '4/38500', [c1.texte, caution(INFO), caisse()]);
    const c2 = await ajouter(INFO, 2500, 'Informative');
    ok('C. second versement informatif : ajouté', c2.j.success && caution(INFO) === '14000/0/0' && historique(INFO) === '1500,2500,10000' && caisse() === '5/41000', [caution(INFO), historique(INFO), caisse()]);

    /* D */
    const attendu = (f) => q("SELECT CONCAT_WS('/', t.str_NAME, IF(c.deductible, 'Déductible', 'Informative'), c.montant, c.conso) FROM caution c JOIN t_tiers_payant t ON t.lg_TIERS_PAYANT_ID = c.tiersPayant_id "
      + f + ' ORDER BY t.str_NAME').split(/\r?\n/).filter(Boolean);
    for (const [libelle, filtre] of [['Informatives', 'WHERE c.deductible = 0'], ['Déductibles', 'WHERE c.deductible = 1'], ['Toutes', '']]) {
      await choisirType(libelle);
      g = await grille();
      const base = attendu(filtre), ecran = g.lignes.map((l) => l.join('/')).sort();
      ok('D. filtre ' + libelle + ' : liste = base, total de pagination = ' + base.length, base.length > 0 && ecran.join('|') === base.slice().sort().join('|') && g.total === base.length
        && new RegExp('\\b' + base.length + '\\b').test(g.barre), JSON.stringify({ ecran, base, total: g.total, barre: g.barre.slice(-60) }));
      const pdf = await imprimer();
      const lignes = pdf.split(/\n/).map((l) => l.trim().replace(/\s+/g, ' ').replace(/(\d)[  ](?=\d{3}\b)/g, '$1'));
      const manquantes = base.filter((l) => { const [n, t, m, c] = l.split('/'); return !lignes.some((x) => x.startsWith(n + ' ' + t + ' ' + m + ' ' + c)); });
      const somme = base.reduce((x, l) => x + Number(l.split('/')[2]), 0);
      ok('D. PDF ' + libelle + ' : mêmes lignes et types, nombre et total', manquantes.length === 0 && lignes.filter((l) => /(Déductible|Informative) \d/.test(l)).length === base.length
        && lignes.some((l) => l.startsWith('TOTAL ' + somme)) && pdf.includes(base.length + ' caution(s)'), JSON.stringify({ manquantes, lignes: lignes.filter(Boolean).slice(0, 14) }));
    }
    const ergo = await p.evaluate(() => { const v = Ext.ComponentQuery.query('cautiontierspayant')[0];
      return v.query('toolbar button, toolbar combobox').filter((c) => c.isVisible()).map((c) => { const r = c.getEl().dom.getBoundingClientRect(); return [c.itemId || c.text || '', Math.round(r.right), Math.round(r.bottom)]; })
        .concat(Array.from(v.getEl().dom.querySelectorAll('.x-action-col-icon')).map((i) => ['icone', Math.round(i.getBoundingClientRect().right), Math.round(i.getBoundingClientRect().bottom)])); });
    ok('D. ergonomie 1280 × 600 : filtre, boutons et icônes visibles dans l\'écran', ergo.length > 5 && ergo.every((e) => e[1] <= 1280 && e[2] <= 600), JSON.stringify(ergo.filter((e) => e[1] > 1280 || e[2] > 600)));

    /* E */
    const VO = C.venteAssurance(api);
    const client = async (nom, tp) => { const cl = await C.clientAssure(api, nom, [{ tp, taux: 100 }]); return { cl, tps: [{ lien: cl.lien(tp), taux: 100, bon: 'BON-' + nom }] }; };
    const bilanVente = (v, tp) => q("SELECT CONCAT_WS('|', p.int_PRICE, p.int_CUST_PART, p.str_STATUT, IFNULL(p.caution_id, 'aucune'), t.int_PRICE, t.int_PRICE_RESTE, t.int_PERCENT, t.str_STATUT, t.str_STATUT_FACTURE)"
      + " FROM t_preenregistrement p JOIN t_preenregistrement_compte_client_tiers_payent t ON t.lg_PREENREGISTREMENT_ID = p.lg_PREENREGISTREMENT_ID WHERE p.lg_PREENREGISTREMENT_ID = '" + v + "'") + '|encours ' + C.encoursTp(tp);
    const cS = await client('CTS', SANS), cI = await client('CTI', INFO), cD = await client('CTD', DED), cA = await client('CTA', ATT);
    /* quantités variées ; la dernière dépasse un plafond de vente posé sur les deux comptes */
    for (const [i, qte] of [1, 3, 4].entries()) {
      if (i === 2) { C.exec('UPDATE t_compte_client_tiers_payant SET dbl_PLAFOND = ' + (P.pu * 2) + " WHERE lg_COMPTE_CLIENT_TIERS_PAYANT_ID IN ('" + cS.tps[0].lien + "', '" + cI.tps[0].lien + "')"); }
      const st = C.stock(P);
      const vS = await VO.vendre(cS.cl, bon(cS.tps), P, qte, { typeVente: '3' }), vI = await VO.vendre(cI.cl, bon(cI.tps), P, qte, { typeVente: '3' });
      const bS = bilanVente(vS.v, SANS), bI = bilanVente(vI.v, INFO);
      const nets = [vS, vI].map((x) => [x.c.net.montantNet, x.c.net.montantTp, x.c.net.message || ''].join('/').replace(/ZZAUDIT-TP-CT\d/g, 'TP'));
      ok('E. vente de ' + qte + ' sur l\'informatif = sans caution (net, parts, statuts, encours), stock −' + (2 * qte) + ', caution intacte',
        bS === bI && nets[0] === nets[1] && /\|aucune\|/.test(bI) && caution(INFO) === '14000/0/0' && C.stock(P) === st - 2 * qte, JSON.stringify({ bS, bI, nets, caution: caution(INFO) }));
      if (i === 2) { ok('E. le plafond s\'applique bien (part client non nulle)', Number(bI.split('|')[1]) > 0, bI); }
      if (i === 1) {
        const an = await api('POST', '../api/v1/vente/' + vI.v + '/annuler', null, { 'X-Client-Ref': 'E2E-CT-I-' + Date.now() }); let st2 = C.stock(P); const premier = st2;
        for (let k = 0; k < 20 && st2 !== st - qte; k++) { await p.waitForTimeout(250); st2 = C.stock(P); }
        ok('E. annulation de la vente informative : stock rendu, caution intacte', an.success && st2 === st - qte && caution(INFO) === '14000/0/0', JSON.stringify({ an: JSON.stringify(an).slice(0, 120), premier, st2, st, c: caution(INFO) }));
        await api('POST', '../api/v1/vente/' + vS.v + '/annuler', null, { 'X-Client-Ref': 'E2E-CT-S-' + Date.now() });
      }
    }
    const vD = await VO.vendre(cD.cl, bon(cD.tps), P, 2, { typeVente: '3' });
    const pris = 2 * P.pu;
    ok('E. vente déductible (fonctionnement actuel) : prise sur la caution', caution(DED) === (20000 - pris) + '/' + pris + '/1' && Number(q("SELECT int_PRICE FROM t_preenregistrement_compte_client_tiers_payent WHERE lg_PREENREGISTREMENT_ID = '" + vD.v + "'")) === pris, caution(DED));
    ok('E. ventes de l\'informatif : facturables (lignes non payées), aucune rattachée à la caution', q("SELECT COUNT(*) FROM t_preenregistrement WHERE caution_id = '" + INFO + "'") === '0');

    /* F */
    await Promise.all([p.waitForResponse((r) => /v1\/cautions\?/.test(r.url()), { timeout: 20000 }), p.locator('.x-btn:visible').getByText('rechercher', { exact: true }).click()]);
    await attendreListe(); await p.waitForTimeout(300);
    const caisseF = caisse();
    const f0 = await cliquerType(DED, false);
    ok('F. caution consommée : icône figée, aucune confirmation proposée', f0.fige && !f0.vue && /Type figé/.test(f0.tip), JSON.stringify(f0));
    const f1 = await api('PUT', '../api/v1/cautions/' + DED + '/type', { deductible: false });
    ok('F. le serveur refuse aussi, avec la raison ; type inchangé', f1.success === false && /ne peut plus changer/.test(f1.msg) && /\/1$/.test(caution(DED)), JSON.stringify(f1));
    const f2 = await cliquerType(API, false);
    ok('F. un seul clic ne change rien : confirmation dans l\'icône', f2.vue && /informative/i.test(f2.texte) && caution(API) === '7000/0/1', JSON.stringify(f2));
    await p.waitForTimeout(5500);
    await cliquerType(API, true);
    g = await grille();
    ok('F. second clic : informative en base et dans la liste, sans mouvement de caisse', caution(API) === '7000/0/0' && type(API) === 'Informative' && caisse() === caisseF, [caution(API), type(API)]);
    await cliquerType(API, true);
    ok('F. et retour à déductible', caution(API) === '7000/0/1');
    const f3 = await api('PUT', '../api/v1/cautions/INCONNUE/type', { deductible: false }), f4 = await api('PUT', '../api/v1/cautions/' + API + '/type', {});
    ok('F. caution inconnue ou type absent : refus lisible, pas d\'erreur 500', f3.http === 200 && f3.success === false && f4.http === 200 && f4.success === false, JSON.stringify([f3, f4]));

    /* G */
    await api('POST', '../api/v1/cautions', { tiersPayantId: ATT, montant: 50000 });
    const caisseG = caisse();
    const v = await VO.ajouter(cA.cl, cA.tps, P, 2, null, '3');
    const net = await VO.net(v, cA.tps);
    const posee = q("SELECT IFNULL(caution_id, 'aucune') FROM t_preenregistrement WHERE lg_PREENREGISTREMENT_ID = '" + v + "'");
    const chg = await api('PUT', '../api/v1/cautions/' + ATT + '/type', { deductible: false });
    const cloture = (d, vente, cl) => api('POST', '../api/v1/vente/cloturer/assurance', { typeVenteId: '3', ayantDroitId: (cl || cA.cl).ayantDroitId, natureVenteId: '1', devis: false, remiseId: null, venteId: vente || v,
      userVendeurId: C.ADMIN, userConseilId: null, montantRecu: d.montantNet, montantRemis: 0, montantPaye: d.montantNet, totalRecap: d.montant, typeRegleId: '1', clientId: (cl || cA.cl).clientId, nom: '',
      sansBon: false, commentaire: '', banque: '', lieux: '', tierspayants: d.tierspayants, partTP: d.montantTp, marge: d.marge, medecinId: null,
      reglements: [{ typeReglement: '1', montant: d.montantNet, montantAttentu: d.montantNet }] });
    const stG = C.stock(P);
    /* vente rappelée par un poste : un refus de clôture ne doit pas effacer la marque du rappel (relecture Codex) */
    C.exec("UPDATE t_preenregistrement SET str_RAPPEL_PAR = '" + C.ADMIN + "', dt_RAPPEL_LE = NOW() WHERE lg_PREENREGISTREMENT_ID = '" + v + "'");
    const marque = () => q("SELECT IFNULL(str_RAPPEL_PAR, 'effacé') FROM t_preenregistrement WHERE lg_PREENREGISTREMENT_ID = '" + v + "'");
    const g1 = await cloture(net);
    ok('G. vente calculée avec la caution, type changé avant la clôture : refus « Recalculez le net », rien d\'écrit',
      posee === ATT && chg.success && g1.success === false && /Recalculez le net/.test(g1.msg) && C.vente(v).statut !== 'is_Closed' && C.stock(P) === stG && caution(ATT) === '50000/0/0',
      JSON.stringify({ posee, chg, g1, stock: [stG, C.stock(P)], c: caution(ATT), vente: C.vente(v) }));
    ok('G. ce refus n\'efface pas la marque de rappel de la vente', marque() === C.ADMIN, marque());
    const net2 = await VO.net(v, cA.tps), g2 = await cloture(net2);
    const bG = bilanVente(v, ATT);
    ok('G. net recalculé : vente close comme sans caution, caution intacte, encours du compte augmenté', g2.success && /\|is_Closed\|aucune\|/.test(bG) && caution(ATT) === '50000/0/0'
      && bG.endsWith('encours ' + 2 * P.pu) && C.stock(P) === stG - 2, JSON.stringify({ g2: JSON.stringify(g2).slice(0, 150), bG, c: caution(ATT) }));

    /* sens inverse : calculée sans caution, puis caution rendue déductible : la vente reste une vente du compte, facturable,
       comme une vente calculée avant l'ajout d'une première caution (comportement d'origine) */
    const tInv = bon(cA.tps), vInv = await VO.ajouter(cA.cl, tInv, P, 1, null, '3'), nInv = await VO.net(vInv, tInv);
    const chgInv = await api('PUT', '../api/v1/cautions/' + ATT + '/type', { deductible: true });
    const cInv = await cloture(nInv, vInv), bInv = bilanVente(vInv, ATT);
    ok('G. sens inverse : vente close hors caution, facturable, encours augmenté, caution intacte', chgInv.success && cInv.success && /\|is_Closed\|aucune\|/.test(bInv)
      && bInv.endsWith('encours ' + 3 * P.pu) && caution(ATT) === '50000/0/1', JSON.stringify([chgInv, cInv.msg, bInv, caution(ATT)]));

    /* J : deux postes en même temps sur la même caution : ni versement ni vente perdus */
    const DUO = C.tiersPayant('CT5', '2'); TPS.push(DUO);
    const cX = await client('CTX', DUO);
    await api('POST', '../api/v1/cautions', { tiersPayantId: DUO, montant: 90000 });
    let attenduSolde = 90000; const perdus = [];
    for (let i = 1; i <= 4; i++) {
      const m = [1000 + i * 5, 2000 + i * 5];
      const r = await Promise.all(m.map((x) => api('POST', '../api/v1/cautions', { tiersPayantId: DUO, montant: x })));
      r.forEach((x, k) => { if (x.success) { attenduSolde += m[k]; versements++; } });
      if (caution(DUO) !== attenduSolde + '/0/1') { perdus.push(caution(DUO) + ' au lieu de ' + attenduSolde); attenduSolde = Number(caution(DUO).split('/')[0]); }
    }
    ok('J. versements simultanés : solde = somme des versements passés en caisse', perdus.length === 0, perdus.join(' ; '));
    const perdues = []; let consoDuo = 0;
    for (let i = 1; i <= 4; i++) {
      const bs = [bon(cX.tps), bon(cX.tps)];
      const vs = [await VO.ajouter(cX.cl, bs[0], P, 1, null, '3'), await VO.ajouter(cX.cl, bs[1], P, 2, null, '3')];
      const ns = [await VO.net(vs[0], bs[0]), await VO.net(vs[1], bs[1])];
      const r = await Promise.all([0, 1].map((k) => cloture(ns[k], vs[k], cX.cl)));
      r.forEach((x, k) => { if (x.success) { consoDuo += (k + 1) * P.pu; } });
      const att = (attenduSolde - consoDuo) + '/' + consoDuo + '/1';
      if (caution(DUO) !== att) { perdues.push(caution(DUO) + ' au lieu de ' + att); consoDuo = Number(caution(DUO).split('/')[1]); attenduSolde = Number(caution(DUO).split('/')[0]) + consoDuo; }
    }
    ok('J. deux ventes closes en même temps : chacune est prise sur la caution', perdues.length === 0 && consoDuo > 0, perdues.join(' ; ') || consoDuo);

    /* K : une vente close pendant qu'une autre, prise sur la même caution, est annulée */
    const ecartsK = [];
    for (let i = 1; i <= 4; i++) {
      const bk = [bon(cX.tps), bon(cX.tps)];
      const v1 = await VO.ajouter(cX.cl, bk[0], P, 1, null, '3'), r1 = await cloture(await VO.net(v1, bk[0]), v1, cX.cl);
      const v2 = await VO.ajouter(cX.cl, bk[1], P2, 2, null, '3'), n2k = await VO.net(v2, bk[1]);
      const [m0, c0] = caution(DUO).split('/').map(Number);
      const [an, r2] = await Promise.all([api('POST', '../api/v1/vente/' + v1 + '/annuler', null, { 'X-Client-Ref': 'E2E-CT-K-' + Date.now() }), cloture(n2k, v2, cX.cl)]);
      const attK = (m0 + (an.success ? P.pu : 0) - (r2.success ? 2 * P2.pu : 0)) + '/' + (c0 - (an.success ? P.pu : 0) + (r2.success ? 2 * P2.pu : 0)) + '/1';
      if (!r1.success || !an.success || !r2.success || caution(DUO) !== attK) { ecartsK.push([caution(DUO) + ' au lieu de ' + attK, r1.msg, an.msg, r2.msg].join(' | ')); }
    }
    ok('K. vente close pendant l\'annulation d\'une autre : les deux comptent sur la caution', ecartsK.length === 0, ecartsK.join(' ; '));

    /* H */
    const rappel = await p.evaluate(async (tps) => { const res = {}; const ctr = Ext.create('testextjs.controller.VenteCtr', { id: 'e2eVenteCtr', application: testextjs.app });
      for (const tp of tps) { res[tp] = await new Promise((r) => { let vu = null; ctr.rappelerCautionCarnet({ isDestroyed: false, setValue: (x) => { vu = x; }, show: () => {} }, { lgTIERSPAYANTID: tp }); setTimeout(() => r(vu), 2500); }); }
      return res; }, [INFO, DED]).catch((e) => ({ erreur: String(e.message) }));
    ok('H. écran de vente : la caution déductible est rappelée, l\'informative non', !rappel.erreur && rappel[INFO] === null && /Caution/.test(rappel[DED] || ''), JSON.stringify(rappel).slice(0, 300));
    const tiers = await api('GET', '../api/v1/cautions?tiersPayantId=' + INFO + '&start=0&limit=20');
    ok('H. API sans filtre : toutes les cautions, comme avant, avec le type en plus', tiers.total === 1 && tiers.data[0].montant === 14000 && tiers.data[0].deductible === false, JSON.stringify(tiers).slice(0, 250));

    /* I */
    const n0 = caisse().split('/').map(Number);
    const i1 = await api('PUT', '../api/v1/cautions', { idCaution: INFO, montant: -4000 });
    const n1 = caisse().split('/').map(Number);
    ok('I. baisse de 4 000 d\'une informative : sortie de caisse de 4 000, historique', i1.success && caution(INFO) === '10000/0/0' && n1[0] === n0[0] + 1 && Math.abs(n1[1] - n0[1]) === 4000 && /-4000/.test(historique(INFO)), JSON.stringify([i1, n0, n1]));
    const i2 = await api('DELETE', '../api/v1/cautions/' + INFO);
    const n2 = caisse().split('/').map(Number);
    ok('I. suppression d\'une informative : le solde de 10 000 sort de la caisse, caution retirée', i2.success && caution(INFO) === '' && n2[0] === n1[0] + 1 && Math.abs(n2[1] - n1[1]) === 10000, JSON.stringify([i2, n1, n2]));
    const i3 = await api('DELETE', '../api/v1/cautions/' + DED);
    ok('I. une déductible consommée ne se supprime toujours pas', i3.success === false && caution(DED) !== '');
    ok('Bilan : ' + (versements + 2) + ' mouvements de caisse de caution, ni plus ni moins (' + versements + ' versements, 1 baisse, 1 suppression)', n2[0] === versements + 2, [caisseG, caisse()]);
    ok('Aucune erreur JavaScript, aucune fenêtre du navigateur', s.erreurs.length === 0 && dialogues.length === 0, s.erreurs.concat(dialogues).join(' | '));
  } catch (e) {
    ok('Parcours sans exception', false, e.stack);
  } finally {
    await ENV_E2E.capture(p, 'caution-type').catch(() => {});
    await s.b.close();
    retirerCautions();
    C.nettoyer();
    ok('Données d\'essai retirées', Number(q('SELECT COUNT(*) FROM caution')) === nbAvant && q('SELECT COUNT(*) FROM t_tiers_payant WHERE lg_TIERS_PAYANT_ID IN (' + ids() + ')') === '0');
    process.exit(C.bilan() ? 1 : 0);
  }
})();
