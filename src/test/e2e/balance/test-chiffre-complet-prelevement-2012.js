/* DEMANDE DU 20/12 : CHIFFRE COMPLET MALGRE LE PRELEVEMENT DU « MENU PERSONNEL ».
 * Le Menu personnel (xtype kobysky) preleve 30 a 35 % des ventes comptant en especes jusqu'a un montant cible : il
 * ecrit intACCOUNT / intPRICEOTHER de la vente, montantAcc / flag / flag_id du mouvement, flaged_amount / flag_id du
 * reglement. Les ecrans habituels doivent rester sur le chiffre reel complet : un seul chiffre, le vrai.
 *
 * Vrai chemin :
 *  - « Menu personnel » ouvert comme l'application ouvre un ecran (menu masque par defaut : composant), periode Du / Au
 *    saisie au clavier, montant saisi, clic sur « Appliquer », attente du nombre de ventes impactees ;
 *  - etats lus avant et apres, chacun dans une session neuve (pas de cache d'etat d'une session a l'autre) :
 *    Balance Vente/Caisse2 (ecran par le menu, reponse du serveur, PDF « Imprimer »), Tableau de bord pharmacien
 *    (reponse et export Excel), Statistique TVA2 (reponse « criterion » et « tvas »), Ticket Z (24 h du jour),
 *    Rapport d'activite.
 * Rapprochement : chaque chiffre apres prelevement = le meme chiffre avant = la base (especes comptant de la balance =
 * somme des reglements especes comptant de la base ; TTC du tableau de bord = TTC comptant de la balance).
 * Bilan : le prelevement n'a touche que les colonnes prevues des ventes du jour ; a la fin, ces colonnes sont remises
 * a leurs valeurs d'origine et la ligne flag retiree : la base est identique a l'instantane du debut.
 * Ergonomie : la Balance Vente/Caisse2 apres prelevement, a 1280 x 600, 1366 x 768 et 1920 x 1080 (ergonomie-ecran).
 * Cas varies : montant cible au-dessus de 35 % de certaines ventes (taux 35 %) et en dessous pour d'autres (30 %),
 * plusieurs ventes, ventes a credit et comptant le meme jour.
 * Lancement : bash D:/projet/p3/avec-verrou.sh domain4 "chiffre-complet" node src/test/e2e/balance/test-chiffre-complet-prelevement-2012.js
 *   avec BASE=http://localhost:11090/prestige DB_TEST=clementine E2E_BASE_LIBRE=1
 */
const { chromium } = require('playwright-core');
const ENV_E2E = require('../outils/poste');
const vues = require('../outils/vues');
const ERGO = require('../outils/ergonomie-ecran');
const { execFileSync } = require('child_process');
const fs = require('fs');
const os = require('os');
const path = require('path');

const res = [];
function ok(n, c, d) { res.push({ n, c: !!c }); console.log((c ? 'PASS' : 'FAIL') + '  ' + n + (d !== undefined ? '  [' + String(d).slice(0, 400) + ']' : '')); }
const q = (s) => execFileSync('mariadb', [...ENV_E2E.MARIADB, '--raw', '--default-character-set=utf8mb4', ENV_E2E.BASE, '-sN'], { input: s, encoding: 'utf8' }).replace(/\r/g, '').trim();
const n = (s) => Number(String(s === undefined || s === null ? '' : s).replace(/[^\d-]/g, '')) || 0;
const BASE_URL = (process.env.BASE || 'http://localhost:8080/prestige').replace(/\/$/, '');
const U = q("SELECT lg_USER_ID FROM t_user WHERE str_LOGIN = '" + ENV_E2E.LOGIN + "'");
const E = q("SELECT lg_EMPLACEMENT_ID FROM t_user WHERE lg_USER_ID = '" + U + "'");

/* jour d'essai : un jour passe avec beaucoup de ventes comptant en especes et des ventes a credit, hors de toute
   periode deja prelevee */
const D = process.env.JOUR_2012 || q("SELECT DATE(p.dt_UPDATED) d FROM vente_reglement vr JOIN t_preenregistrement p ON p.lg_PREENREGISTREMENT_ID = vr.vente_id"
  + " JOIN mvttransaction m ON m.pkey = p.lg_PREENREGISTREMENT_ID WHERE p.lg_TYPE_VENTE_ID = '1' AND vr.type_regelement = '1' AND p.str_STATUT = 'is_Closed'"
  + " AND p.imported = 0 AND m.lg_EMPLACEMENT_ID = '" + E + "' AND p.dt_UPDATED BETWEEN CURDATE() - INTERVAL 60 DAY AND CURDATE() - INTERVAL 1 DAY"
  + " AND NOT EXISTS (SELECT 1 FROM flag f WHERE DATE_FORMAT(p.dt_UPDATED, '%Y%m%d') BETWEEN f.date_start AND f.date_end)"
  + " GROUP BY d HAVING COUNT(*) >= 20 AND EXISTS (SELECT 1 FROM t_preenregistrement c WHERE c.lg_TYPE_VENTE_ID <> '1' AND c.str_STATUT = 'is_Closed' AND DATE(c.dt_UPDATED) = d)"
  + " ORDER BY d DESC LIMIT 1");
const JJ = String(D).split('-').reverse().join('/');
const DU = " p.dt_UPDATED >= '" + D + "' AND p.dt_UPDATED < DATE_ADD('" + D + "', INTERVAL 1 DAY) ";

/* instantane des colonnes ecrites par le prelevement, pour toutes les ventes du jour, et des compteurs de tables */
const instantane = () => ({
  ventes: q("SELECT GROUP_CONCAT(CONCAT_WS(':', p.lg_PREENREGISTREMENT_ID, p.int_ACCOUNT, p.int_PRICE_OTHER) ORDER BY p.lg_PREENREGISTREMENT_ID SEPARATOR '|') FROM t_preenregistrement p WHERE" + DU),
  mvts: q("SELECT GROUP_CONCAT(CONCAT_WS(':', m.pkey, m.montantAcc, IFNULL(CAST(m.flag AS UNSIGNED), 'n'), IFNULL(m.flag_id, 'n')) ORDER BY m.pkey SEPARATOR '|') FROM mvttransaction m JOIN t_preenregistrement p ON p.lg_PREENREGISTREMENT_ID = m.pkey WHERE" + DU),
  regs: q("SELECT GROUP_CONCAT(CONCAT_WS(':', vr.id, IFNULL(vr.flaged_amount, 'n'), IFNULL(vr.flag_id, 'n')) ORDER BY vr.id SEPARATOR '|') FROM vente_reglement vr JOIN t_preenregistrement p ON p.lg_PREENREGISTREMENT_ID = vr.vente_id WHERE" + DU),
  prix: q("SELECT MD5(GROUP_CONCAT(CONCAT(lg_PREENREGISTREMENT_ID, int_PRICE, int_PRICE_REMISE, str_STATUT) ORDER BY lg_PREENREGISTREMENT_ID)) FROM t_preenregistrement p WHERE" + DU),
  compteurs: q("SELECT CONCAT_WS(':', (SELECT COUNT(*) FROM flag), (SELECT COUNT(*) FROM mvttransaction), (SELECT COUNT(*) FROM vente_reglement), (SELECT COUNT(*) FROM t_preenregistrement), (SELECT COUNT(*) FROM t_preenregistrement_detail), (SELECT COALESCE(SUM(int_PRICE), 0) FROM t_preenregistrement WHERE" + DU.replace(/p\./g, '') + "))"),
});

/* base : especes comptant de la balance (meme formule que la colonne : montant attendu moins hors CA) */
const especesComptantBase = () => n(q("SELECT IFNULL(SUM(vr.montant_attentu - IFNULL(vr.amount_non_ca, 0)), 0) FROM vente_reglement vr JOIN t_preenregistrement p ON p.lg_PREENREGISTREMENT_ID = vr.vente_id"
  + " JOIN mvttransaction m ON m.pkey = p.lg_PREENREGISTREMENT_ID WHERE" + DU + " AND p.str_STATUT = 'is_Closed' AND p.lg_TYPE_VENTE_ID = '1' AND p.imported = 0"
  + " AND m.lg_EMPLACEMENT_ID = '" + E + "' AND vr.type_regelement = '1'"
  + " AND EXISTS (SELECT 1 FROM t_preenregistrement_detail d WHERE d.lg_PREENREGISTREMENT_ID = p.lg_PREENREGISTREMENT_ID)"));

const telecharger = (p, url) => p.evaluate(async (u) => { const r = await fetch(u); const a = new Uint8Array(await r.arrayBuffer()); let s = ''; for (let i = 0; i < a.length; i++) { s += String.fromCharCode(a[i]); } return btoa(s); }, url);
const fichier = (b64, ext) => { const f = path.join(os.tmpdir(), 'ZZE2E-2012-' + Date.now() + ext); fs.writeFileSync(f, Buffer.from(b64, 'base64')); return f; };
/* PDF : texte mis en page, sans les lignes d'horodatage de l'edition */
const textePdf = (b64) => { const f = fichier(b64, '.pdf'); try { return execFileSync('pdftotext', ['-layout', f, '-'], { encoding: 'utf8' }).replace(/\r/g, '').split('\n').filter((l) => !/\d{2}:\d{2}(:\d{2})?/.test(l) && !/Imprim|Page \d/i.test(l)).join('\n'); } finally { fs.unlinkSync(f); } };
/* Excel (xlsx) : toutes les cellules non vides de toutes les feuilles (les montants y sont parfois du texte) */
const cellulesXlsx = (b64) => { const f = fichier(b64, '.xlsx'); try { return execFileSync('python', ['-X', 'utf8', '-c', "import sys,json,openpyxl;w=openpyxl.load_workbook(sys.argv[1],data_only=True);print(json.dumps([[c.coordinate,c.value] for s in w.worksheets for r in s.iter_rows() for c in r if c.value is not None and str(c.value).strip() and not __import__('re').match(r'^\\d{2}:\\d{2}', str(c.value))]))", f], { encoding: 'utf8' }); } finally { fs.unlinkSync(f); } };

/* Excel du tableau de bord : cellule de la colonne « C.A.NET » sur la ligne du jour (JJ en colonne B) */
const caNetXls = (cells) => { const t = cells.find((c) => String(c[1]).trim() === 'C.A.NET'); const d = cells.find((c) => String(c[1]).trim() === JJ);
  if (!t || !d) { return null; } const col = t[0].replace(/\d+/g, ''), lig = d[0].replace(/\D+/g, ''); const c = cells.find((x) => x[0] === col + lig); return c ? n(c[1]) : null; };

/* tous les etats, dans une session neuve */
async function lireEtats(b) {
  const ctx = await b.newContext({ viewport: { width: 1280, height: 600 }, acceptDownloads: true });
  const p = await ctx.newPage();
  try {
    await vues.connexion(p, ENV_E2E.LOGIN, 'e2etest');
    await vues.ouvrirMenu(p, 'GESTION COURANTE', 'Balance Vente/Caisse2');
    await vues.saisir(p, 'balancesalecahs #dtStart', JJ);
    await vues.saisir(p, 'balancesalecahs #dtEnd', JJ);
    const rep = p.waitForResponse((r) => /balancesalecash\?/.test(r.url()) && r.request().method() === 'GET', { timeout: 180000 });
    await vues.cliquer(p, 'balancesalecahs #rechercher');
    const bal = await (await rep).json();
    const vno = (bal.data || []).find((x) => x.typeVente === 'VNO') || {};
    await p.waitForTimeout(1500);
    /* retour Codex : les chiffres rendus a l'ecran, pas seulement la reponse */
    const texteEcran = (await p.evaluate(() => Ext.ComponentQuery.query('balancesalecahs')[0].getEl().dom.innerText)).replace(/[\s\u00a0\u202f.]/g, '');
    const pdfBal = textePdf(await telecharger(p, BASE_URL + '/api/v1/balance/balancesalecash/pdf?dtStart=' + D + '&dtEnd=' + D));
    const api = (u) => p.evaluate(async (x) => (await fetch(x)).text(), BASE_URL + u);
    const tab = JSON.parse(await api('/api/v1/tableau-board/tableau?dtStart=' + D + '&dtEnd=' + D));
    const xls = cellulesXlsx(await telecharger(p, BASE_URL + '/ExcelExporter?mode=TABLEAU&dtStart=' + D + '&dtEnd=' + D));
    const tvaC = JSON.parse(await api('/api/v3/tvas/criterion?dtStart=' + D + '&dtEnd=' + D));
    const tva = JSON.parse(await api('/api/v3/tvas?dtStart=' + D + '&dtEnd=' + D));
    const tz = await p.evaluate(async (x) => (await fetch(x.u, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(x.c) })).text(),
      { u: BASE_URL + '/api/v1/caisse/fetch-tickez', c: { dtStart: D, dtEnd: D, hrStart: '00:00', hrEnd: '23:59', userId: 'ALL', description: 'ALL' } });
    const act = await api('/api/v1/recap/activites?dt_start=' + D + '&dt_end=' + D);
    /* jour sans heure ni date d'edition dans l'Excel : comparaison cellule par cellule */
    if (!/^\s*\{/.test(tz) || !/^\s*\{/.test(act)) { throw new Error('Ticket Z ou rapport d\'activité : réponse invalide'); }
    const sommeTva = (j) => (j.data || []).reduce((s, x) => s + n(x['Total TTC'] !== undefined ? x['Total TTC'] : x.montantTtc), 0);
    return {
      ecranTTC: texteEcran.includes(String(n(vno.montantTTC))), ecranEsp: texteEcran.includes(String(n(vno.montantEsp))), comptantTTC: n(vno.montantTTC), comptantNet: n(vno.montantNet), comptantEsp: n(vno.montantEsp), comptantModes: n(vno.totalModeReglement),
      balance: JSON.stringify(bal.data), pdfBal, tableau: JSON.stringify(tab.data || tab), xls, tvaCriterion: sommeTva(tvaC), tva: sommeTva(tva),
      tvaDetail: JSON.stringify(tvaC.data), ticketZ: tz.replace(/"(heure|dateEdition|date)[^,]*,/g, ''), activites: act,
    };
  } finally { await ctx.close(); }
}

(async () => {
  const b = await ENV_E2E.lancer(chromium);
  const avant = instantane();
  /* instantane garde sur disque avant le prelevement : si le test s'arrete net, la remise reste possible */
  fs.writeFileSync(path.join(os.tmpdir(), 'ZZE2E-2012-instantane-' + D + '.json'), JSON.stringify(avant));
  let ponctionFaite = false;
  try {
    ok('Précondition : jour d\'essai passé hors de tout prélèvement (' + D + '), compte e2e', !!D && !!U && !!E, D);
    const ref = await lireEtats(b);
    const espBase = especesComptantBase();
    ok('Avant : espèces comptant de la balance = base', ref.comptantEsp === espBase, ref.comptantEsp + ' / ' + espBase);
    ok('Avant : l\'écran Balance Vente/Caisse2 affiche le TTC et les espèces comptant de la réponse', ref.ecranTTC && ref.ecranEsp);
    ok('Avant : chiffre comptant non nul', ref.comptantTTC > 0 && ref.comptantNet > 0, ref.comptantTTC);
    const xlsN = JSON.parse(ref.xls || '[]');
    ok('Avant : export Excel du tableau de bord : C.A. net = total TTC de la Statistique TVA2', caNetXls(xlsN) === ref.tvaCriterion, caNetXls(xlsN) + ' / TVA2 ' + ref.tvaCriterion);
    ok('Avant : Statistique TVA2 et TVA lues (total TTC non nul)', ref.tvaCriterion > 0 && ref.tva > 0, ref.tvaCriterion + ' / ' + ref.tva);

    /* prelevement par l'ecran : montant cible = 25 % des especes comptant du jour (taux 35 % puis 30 % selon les
       ventes, plusieurs ventes touchees) */
    const cible = Math.max(5, Math.round(espBase * 0.25 / 5) * 5);
    const ctx = await b.newContext({ viewport: { width: 1366, height: 768 } });
    const p = await ctx.newPage();
    await vues.connexion(p, ENV_E2E.LOGIN, 'e2etest');
    await vues.ouvrirEcran(p, 'GESTION DES FICHIERS', 'Menu personnel', 'kobysky');
    await p.waitForFunction(() => Ext.getCmp('dt_action_start') && Ext.getCmp('dt_action_start').isVisible(true), null, { timeout: 60000 });
    /* comportement d'origine : a l'ouverture, « Afficher CA » du jour sans vente affiche une fenetre d'erreur vide ;
       l'utilisateur clique sur OK */
    await p.waitForTimeout(2500);
    const okBox = await p.evaluate(() => (Ext.MessageBox.isVisible() ? Ext.MessageBox.down('button[itemId=ok]').getId() : null));
    if (okBox) { await p.click('#' + okBox); }
    ok('Menu personnel : ouverture (fenêtre d\'erreur vide d\'origine fermée par OK : ' + !!okBox + ')', true);
    await vues.saisir(p, '#dt_action_start', JJ);
    await vues.saisir(p, '#dt_end_action', JJ);
    await vues.saisir(p, '#fixedamount', String(cible));
    const rp = p.waitForResponse((r) => /custom\/ponctionner/.test(r.url()), { timeout: 600000 });
    /* retour Codex : la remise a l'identique est due des le clic, meme si la reponse se perd */
    ponctionFaite = true;
    await vues.cliquer(p, 'kobysky #fixecontainer button[text=Appliquer]');
    const rj = await (await rp).json().catch(() => ({}));
    await p.waitForFunction(() => Ext.getCmp('nb').isVisible(true), null, { timeout: 60000 }).catch(() => {});
    const nb = await p.evaluate(() => Ext.getCmp('nb').getValue());
    await ctx.close();
    const touchees = n(q("SELECT COUNT(*) FROM vente_reglement vr JOIN t_preenregistrement p ON p.lg_PREENREGISTREMENT_ID = vr.vente_id WHERE" + DU + " AND vr.flag_id IS NOT NULL"));
    const preleve = n(q("SELECT IFNULL(SUM(vr.flaged_amount), 0) FROM vente_reglement vr JOIN t_preenregistrement p ON p.lg_PREENREGISTREMENT_ID = vr.vente_id WHERE" + DU + " AND vr.flag_id IS NOT NULL"));
    const reecrites = n(q("SELECT COUNT(*) FROM t_preenregistrement p JOIN mvttransaction m ON m.pkey = p.lg_PREENREGISTREMENT_ID WHERE" + DU + " AND m.flag_id IS NOT NULL AND p.int_ACCOUNT = m.montantAcc"));
    ok('Prélèvement appliqué par l\'écran (« ' + nb + ' »), plusieurs ventes touchées', rj.success === true && touchees >= 2, touchees + ' ventes, ' + preleve + ' F prélevés, cible ' + cible);
    ok('Prélèvement : intACCOUNT des ventes touchées réécrit au montant prélevé', reecrites === touchees, reecrites + ' / ' + touchees);
    ok('Prélèvement : total prélevé = flag.montant, sans dépasser la cible', preleve === n(q("SELECT montant FROM flag ORDER BY date_start DESC LIMIT 1")) && preleve <= cible, preleve);

    /* bilan du prelevement : seules les colonnes prevues ont change, et seulement pour les ventes touchees */
    const pendant = instantane();
    ok('Bilan : aucune ligne créée ou supprimée hors de la ligne flag, prix des ventes inchangés',
      pendant.compteurs.split(':').slice(1).join(':') === avant.compteurs.split(':').slice(1).join(':') && n(pendant.compteurs.split(':')[0]) === n(avant.compteurs.split(':')[0]) + 1,
      avant.compteurs + ' -> ' + pendant.compteurs);

    /* retour Codex : bilan ligne par ligne, seules les ventes prelevees changent, et seulement les colonnes prevues */
    const diff = (x, y) => { const a = new Map(x.split('|').map((l) => [l.split(':')[0], l])); return y.split('|').filter((l) => a.get(l.split(':')[0]) !== l).map((l) => l.split(':')[0]); };
    const ids = q("SELECT GROUP_CONCAT(vr.vente_id ORDER BY vr.vente_id SEPARATOR '|') FROM vente_reglement vr JOIN t_preenregistrement p ON p.lg_PREENREGISTREMENT_ID = vr.vente_id WHERE" + DU + " AND vr.flag_id IS NOT NULL").split('|');
    const dv = diff(avant.ventes, pendant.ventes), dm = diff(avant.mvts, pendant.mvts);
    ok('Bilan ligne par ligne : ventes et mouvements modifiés = exactement les ventes prélevées', dv.length === ids.length && dm.length === ids.length && dv.every((x) => ids.includes(x)) && dm.every((x) => ids.includes(x)), dv.length + ' / ' + dm.length + ' / ' + ids.length);
    ok('Bilan ligne par ligne : chaque prix de vente du jour inchangé', q("SELECT MD5(GROUP_CONCAT(CONCAT(lg_PREENREGISTREMENT_ID, int_PRICE, int_PRICE_REMISE, str_STATUT) ORDER BY lg_PREENREGISTREMENT_ID)) FROM t_preenregistrement p WHERE" + DU) === avant.prix);

    const apres = await lireEtats(b);
    for (const [cle, lib] of [['comptantTTC', 'Balance : TTC comptant'], ['comptantNet', 'Balance : net comptant'], ['comptantEsp', 'Balance : espèces comptant'],
      ['comptantModes', 'Balance : total des modes comptant'], ['balance', 'Balance : toutes les lignes (réponse)'], ['pdfBal', 'Balance : PDF « Imprimer »'],
      ['tableau', 'Tableau de bord pharmacien : toutes les lignes'], ['xls', 'Tableau de bord pharmacien : export Excel'],
      ['tvaCriterion', 'Statistique TVA2 : total TTC'], ['tvaDetail', 'Statistique TVA2 : chaque taux'], ['tva', 'Statistique TVA : total TTC'],
      ['ticketZ', 'Ticket Z'], ['activites', 'Rapport d\'activité']]) {
      ok('Après prélèvement, chiffre complet inchangé : ' + lib, apres[cle] === ref[cle], typeof ref[cle] === 'number' ? ref[cle] + ' / ' + apres[cle] : (apres[cle] === ref[cle] ? 'identique' : 'différent'));
    }
    ok('Après : l\'écran affiche le TTC et les espèces comptant complets', apres.ecranTTC && apres.ecranEsp);
    ok('Après : espèces comptant = base', apres.comptantEsp === especesComptantBase(), apres.comptantEsp);
    ok('Après : export Excel du tableau de bord : C.A. net = total TTC de la Statistique TVA2', caNetXls(JSON.parse(apres.xls || '[]')) === apres.tvaCriterion, caNetXls(JSON.parse(apres.xls || '[]')) + ' / ' + apres.tvaCriterion);
    ok('Après : le PDF de la balance porte le TTC comptant de l\'écran', apres.pdfBal.replace(/[\s.]/g, '').includes(String(apres.comptantTTC)), apres.comptantTTC);

    /* ergonomie de l'ecran complet, prelevement en place */
    const ce = await b.newContext({ viewport: { width: 1280, height: 600 } });
    const pe = await ce.newPage();
    await vues.connexion(pe, ENV_E2E.LOGIN, 'e2etest');
    await vues.ouvrirMenu(pe, 'GESTION COURANTE', 'Balance Vente/Caisse2');
    await vues.saisir(pe, 'balancesalecahs #dtStart', JJ);
    await vues.saisir(pe, 'balancesalecahs #dtEnd', JJ);
    const re = pe.waitForResponse((r) => /balancesalecash\?/.test(r.url()), { timeout: 180000 });
    await vues.cliquer(pe, 'balancesalecahs #rechercher');
    await re;
    await ERGO.controler(pe, ok, { racine: 'balancesalecahs', libelle: 'Balance Vente/Caisse2 (prélèvement en place)' });
    await ce.close();
  } catch (e) {
    ok('Déroulé sans erreur', false, e && e.stack);
  } finally {
    /* retrait des donnees : colonnes remises a l'identique, ligne flag du test retiree */
    if (ponctionFaite) {
      const sql = [];
      for (const l of avant.ventes.split('|')) { const [id, acc, other] = l.split(':'); sql.push("UPDATE t_preenregistrement SET int_ACCOUNT = " + acc + ", int_PRICE_OTHER = " + other + " WHERE lg_PREENREGISTREMENT_ID = '" + id + "' AND (int_ACCOUNT <> " + acc + " OR int_PRICE_OTHER <> " + other + ");"); }
      for (const l of avant.mvts.split('|')) { const [id, acc, fl, fid] = l.split(':'); sql.push("UPDATE mvttransaction SET montantAcc = " + acc + ", flag = " + (fl === 'n' ? 'NULL' : fl) + ", flag_id = " + (fid === 'n' ? 'NULL' : "'" + fid + "'") + " WHERE pkey = '" + id + "' AND flag_id IS NOT NULL;"); }
      for (const l of avant.regs.split('|')) { const [id, fa, fid] = l.split(':'); sql.push("UPDATE vente_reglement SET flaged_amount = " + (fa === 'n' ? 'NULL' : fa) + ", flag_id = " + (fid === 'n' ? 'NULL' : "'" + fid + "'") + " WHERE id = '" + id + "' AND flag_id IS NOT NULL;"); }
      sql.push("DELETE FROM flag WHERE date_start = " + D.replace(/-/g, '') + " AND date_end = " + D.replace(/-/g, '') + ";");
      q(sql.join('\n'));
    }
    const fin = instantane();
    ok('Bilan final : base identique à l\'instantané du début (ventes, mouvements, règlements, compteurs)',
      fin.ventes === avant.ventes && fin.mvts === avant.mvts && fin.regs === avant.regs && fin.compteurs === avant.compteurs);
    await b.close();
  }
  const ko = res.filter((r) => !r.c).length;
  console.log('\n' + (res.length - ko) + ' / ' + res.length + ' controles reussis');
  process.exit(ko ? 1 : 0);
})();
