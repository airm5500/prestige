/* DEMANDE DU 28/12 : LES MOIS REPRIS D'UN AUTRE LOGICIEL DANS LA BALANCE, LE RECAPITULATIF D'ACTIVITE ET LES TABLEAUX
 * DE BORD (suite du point 10 du plan du 14/12).
 *
 * Chaque ecran ajoute une ligne « Repris d'un autre logiciel » et un total « Prestige + repris » ; les totaux Prestige ne
 * changent pas. Reglages du menu « Reprise de l'historique » (confirmation dans le bouton) :
 *  - saisie simple (par defaut) : CA TTC et achats ; comptant, credit, marge et TVA vides ;
 *  - saisie detaillee : comptant, credit, marge et TVA saisis (facultatifs, comptant + credit = CA TTC) et affiches ;
 *  - mois couvert en partie par la periode : non compte et signale (par defaut), ou prorata des jours, « estime ».
 *
 * Par l'ecran (souris et clavier), compte e2e :
 *  1. reglages par defaut (Simple, Non compte), saisie de trois mois aux montants differents, dont le mois du basculement
 *     (Prestige + repris dans le meme mois) et un mois sans nombre de ventes ;
 *  2. rapprochement ligne par ligne, pour chaque periode (mois entiers sans vente Prestige, mois du basculement avec
 *     ventes Prestige, periode qui coupe un mois) : balance a l'ecran = API = base ; recapitulatif d'activite a l'ecran =
 *     API = base ; tableau de bord du pharmacien a l'ecran = API = base ; courbe du tableau de bord = API = base ;
 *     totaux Prestige identiques avant et apres la reprise (balance, recapitulatif, tableau de bord, courbe) ;
 *  3. reglage « prorata » : mois coupe compte au prorata des jours, marque « estime » ;
 *  4. reglage « detaillee » : champs et colonnes affiches ; refus si comptant + credit <> CA TTC (rien d'ecrit) ;
 *     comptant, credit, marge et TVA dans la balance et le recapitulatif ; periode ou un mois n'a pas le detail : vide ;
 *  5. retour a « simple » : les champs detailles ne s'affichent plus ; un CA TTC modifie en saisie simple vide le detail,
 *     un CA TTC inchange le garde ;
 *  6. bilan : t_historique_externe et reglages revenus a l'avant, aucune vente, aucun mouvement de stock ; aucune
 *     fenetre surgissante, aucune erreur JS ; a 1280 x 600 les reglages et « Enregistrer » sont visibles.
 * Les mois utilises doivent etre libres au depart ; le test retire tout ce qu'il a ecrit et remet les reglages.
 */
const A = require('../audits/commun');
const vues = require('../outils/vues');
const privilegeEssai = require('../support/privilege-essai');
const ENV_E2E = require('../outils/poste');
const { ok, q, exec } = A;
const fs = require('fs'), path = require('path');
const { execFileSync } = require('child_process');
/* nombre comme dans le PDF (separateur de milliers : espace) */
const nfr = (v) => String(v).replace(/\B(?=(\d{3})+(?!\d))/g, ' ');

/* clic sur « imprimer » de la balance : PDF lu avec pdftotext, onglet referme */
async function pdfBalance(p) {
  const ctx = p.context();
  const [rep] = await Promise.all([ctx.waitForEvent('response', { predicate: (r) => r.url().includes('/balancesalecash/pdf'), timeout: 180000 }).catch(() => null),
    vues.cliquer(p, 'balancesalecahs #imprimer')]);
  let corps = rep ? await rep.body().catch(() => null) : null;
  if (rep && (!corps || corps.slice(0, 4).toString() !== '%PDF')) { corps = await (await ctx.request.get(rep.url())).body().catch(() => null); }
  let texte = '';
  if (corps && corps.slice(0, 4).toString() === '%PDF') {
    const f = path.join(ENV_E2E.TMP, 'e2e-reprise-balance.pdf'); fs.writeFileSync(f, corps);
    texte = execFileSync('pdftotext', ['-raw', f, '-'], { encoding: 'utf8' }).replace(/\s+/g, ' ');
    fs.unlinkSync(f);
  }
  await p.waitForTimeout(500);
  for (const pg of ctx.pages()) { if (pg !== p) { await pg.close().catch(() => {}); } }
  return texte;
}

/* menu d'un ecran par son composant : le libelle change d'une base a l'autre */
async function ouvrirParComposant(p, xtype) {
  const m = await p.evaluate((x) => { let t = null; Ext.ComponentQuery.query('navigation')[0].getStore().getRootNode().cascadeBy((n) => { if (!t && n.get('id') === x) { t = [n.parentNode.get('text'), n.get('text')]; } }); return t; }, xtype);
  if (!m) { throw new Error('Menu absent pour ' + xtype); }
  await vues.ouvrirMenu(p, m[0], m[1]);
}

const BASC = q("SELECT DATE_FORMAT(MIN(dt_UPDATED), '%Y-%m') FROM t_preenregistrement WHERE str_STATUT = 'is_Closed'");
const LIBELLES = ['Janvier', 'Février', 'Mars', 'Avril', 'Mai', 'Juin', 'Juillet', 'Août', 'Septembre', 'Octobre', 'Novembre', 'Décembre'];
const AN = Number(q('SELECT YEAR(CURDATE())'));
/* un an avant le basculement : mois entiers sans vente Prestige */
const AV = Number((BASC || '2000-01').slice(0, 4)) - 1;
const M1 = { mois: `${AV}-05`, caTtc: 4812345, achatsTtc: 3100007, caHt: 4100000, nbVentes: 1234 };
const M2 = { mois: `${AV}-06`, caTtc: 6000015, achatsTtc: 4444444, caHt: null, nbVentes: null };
const M3 = { mois: BASC, caTtc: 2500003, achatsTtc: 1000001, caHt: null, nbVentes: 300 };
const CAS = [M1, M2, M3];
const DET = { comptant: 4000010, credit: 2000005, marge: 1500000, tva: 900000 };
const ecrits = new Set();
const fin = (m) => { const [a, n] = m.split('-').map(Number); return `${m}-${String(new Date(a, n, 0).getDate()).padStart(2, '0')}`; };
const fr = (iso) => iso.split('-').reverse().join('/');
const nombre = (t) => { const x = String(t || '').replace(/[^\d-]/g, ''); return x === '' || x === '-' ? null : Number(x); };
const parametre = (k) => q(`SELECT str_VALUE FROM t_parameters WHERE str_KEY = '${k}'`);
/* part de la reprise d'une periode, calculee en base, independamment du code : mois entiers (et partiels au prorata) */
function attenduBase(du, au, prorata, colonne) {
  const lignes = q(`SELECT mois, ${colonne} FROM t_historique_externe WHERE mois BETWEEN LEFT('${du}', 7) AND LEFT('${au}', 7)`)
    .split(/\r?\n/).filter(Boolean).map((l) => l.split('\t'));
  let s = 0, manque = false, compte = 0;
  for (const [m, v] of lignes) {
    const debut = `${m}-01`, f = fin(m);
    const a = debut < du ? du : debut, b = f > au ? au : f;
    const jours = (Date.parse(b) - Date.parse(a)) / 864e5 + 1, mois = Number(f.slice(8));
    if (jours < mois && !prorata) { continue; }
    compte++;
    if (v === 'NULL' || v === '') { manque = true; continue; }
    s += jours < mois ? Math.round(Number(v) * jours / mois) : Number(v);
  }
  return manque || !compte ? null : s;
}

async function ouvrirReprise(p) {
  await ouvrirParComposant(p, 'reprisehistorique');
  await p.waitForFunction(() => { const e = Ext.ComponentQuery.query('reprisehistorique')[0]; return e && e.isVisible(true) && e.down('#saisieSimple'); }, null, { timeout: 30000 });
  await p.waitForTimeout(1200);
}
const messageReprise = (p) => p.evaluate(() => { const c = Ext.ComponentQuery.query('reprisehistorique #message')[0]; return c && c.getEl() ? c.getEl().dom.textContent.trim() : ''; });
const reglagesEcran = (p) => p.evaluate(() => { const e = Ext.ComponentQuery.query('reprisehistorique')[0];
  const b = (id) => { const x = e.down('#' + id); return x.pressed === true; };
  return { simple: b('saisieSimple'), detaillee: b('saisieDetaillee'), nonCompte: b('partielleNonCompte'), prorata: b('partielleProrata'),
    detailVisible: e.down('#detail').isVisible(true), colonne: e.down('#grille').down('#colComptant').isVisible(true) }; });

/* clic sur un reglage : premier clic « Confirmer ? » dans le bouton, second clic enregistre */
async function reglage(p, id) {
  await vues.cliquer(p, 'reprisehistorique #' + id);
  await p.waitForTimeout(600);
  const arme = await p.evaluate((i) => Ext.ComponentQuery.query('reprisehistorique #' + i)[0].getText(), id);
  const rep = p.waitForResponse((x) => /reprise-historique\/reglages/.test(x.url()), { timeout: 20000 }).catch(() => null);
  await vues.cliquer(p, 'reprisehistorique #' + id);
  const r = await rep;
  const corps = r ? await r.json().catch(() => ({})) : null;
  await p.waitForResponse((x) => /reprise-historique$/.test(x.url().split('?')[0]) && x.request().method() === 'GET', { timeout: 20000 }).catch(() => null);
  await p.waitForTimeout(800);
  return { arme, corps };
}

async function saisirMois(p, c, detail) {
  await vues.choisir(p, 'reprisehistorique #annee', String(Number(c.mois.slice(0, 4))));
  await vues.choisir(p, 'reprisehistorique #mois', LIBELLES[Number(c.mois.slice(5, 7)) - 1]);
  const champs = [['caTtc', c.caTtc], ['achatsTtc', c.achatsTtc], ['caHt', c.caHt], ['nbVentes', c.nbVentes]];
  if (detail) { for (const k of ['comptant', 'credit', 'marge', 'tva']) { champs.push([k, detail[k]]); } }
  for (const [champ, v] of champs) {
    if (v === null || v === undefined) {
      await vues.cliquer(p, 'reprisehistorique #' + champ);
      await p.keyboard.press('Control+A'); await p.keyboard.press('Delete'); await p.keyboard.press('Tab');
    } else {
      await vues.saisir(p, 'reprisehistorique #' + champ, String(v));
    }
  }
}
async function enregistrer(p) {
  await vues.cliquer(p, 'reprisehistorique #btnEnregistrer');
  await p.waitForTimeout(600);
  const arme = await p.evaluate(() => Ext.ComponentQuery.query('reprisehistorique #btnEnregistrer')[0].getText());
  const rep = p.waitForResponse((x) => /\/reprise-historique$/.test(x.url().split('?')[0]) && x.request().method() === 'POST', { timeout: 20000 }).catch(() => null);
  await vues.cliquer(p, 'reprisehistorique #btnEnregistrer');
  const r = await rep;
  const corps = r ? await r.json().catch(() => ({})) : null;
  await p.waitForTimeout(1500);
  return { arme, corps };
}

/* ------------------------------------------------------------------ balance vente / caisse */
async function ouvrirBalance(p) {
  await ouvrirParComposant(p, 'balancesalecahs');
  await p.waitForFunction(() => Ext.ComponentQuery.query('balancesalecahs #balanceGrid').length > 0, null, { timeout: 30000 });
  await p.waitForFunction(() => !Ext.ComponentQuery.query('balancesalecahs #balanceGrid')[0].getStore().isLoading(), null, { timeout: 180000 });
  await p.waitForTimeout(1500);
}
async function balance(p, du, au) {
  await vues.saisirPeriode(p, 'balancesalecahs #dtEnd', fr(du), fr(au));
  const rep = p.waitForResponse((r) => /\/balancesalecash\?/.test(r.url()) && r.url().includes('dtStart=' + du) && r.url().includes('dtEnd=' + au), { timeout: 180000 });
  await vues.cliquer(p, 'balancesalecahs #rechercher');
  const json = await (await rep).json();
  await p.waitForFunction(() => !Ext.ComponentQuery.query('balancesalecahs #balanceGrid')[0].getStore().isLoading(), null, { timeout: 180000 });
  await p.waitForTimeout(1500);
  const ecran = await p.evaluate(() => {
    const v = Ext.ComponentQuery.query('balancesalecahs #ventilationBalance')[0].getEl().dom;
    const ligne = (k) => { const tr = v.querySelector('tr[data-vb="' + k + '"]'); return tr ? Array.from(tr.querySelectorAll('td')).map((td) => td.textContent.trim()) : null; };
    const kpi = (k) => { const d = v.querySelector('[data-vb="' + k + '"] .vb-kpi-val'); return d ? d.textContent.trim() : null; };
    const total = Array.from(v.querySelectorAll('tr.vb-total')).find((tr) => /^TOTAL$/.test(tr.querySelector('td').textContent.trim()));
    return { repris: ligne('repris'), comptant: ligne('repris-comptant'), credit: ligne('repris-credit'), total: ligne('totalAvecRepris'),
      mention: ligne('mentionRepris'), achats: kpi('achatsRepris'), achatsTotal: kpi('achatsAvecRepris'), marge: kpi('margeReprise'), tva: kpi('tvaReprise'),
      totalPrestige: total ? Array.from(total.querySelectorAll('td')).map((td) => td.textContent.trim()) : null, texte: v.innerText };
  });
  return { json, ecran };
}

/* ------------------------------------------------------------------ recapitulatif d'activite */
async function ouvrirRecap(p) {
  await ouvrirParComposant(p, 'activitiessummary');
  await p.waitForFunction(() => Ext.ComponentQuery.query('activitiessummary').some((x) => x.isVisible(true)), null, { timeout: 30000 });
  await p.waitForTimeout(2500);
}
async function recap(p, du, au) {
  await vues.saisirPeriode(p, 'activitiessummary #dt_end_activities', fr(du), fr(au));
  const rep = p.waitForResponse((r) => /recap\/activites/.test(r.url()) && r.url().includes('dt_start=' + du), { timeout: 180000 });
  await vues.cliquer(p, 'activitiessummary #btnRechercherActivites');
  const json = await (await rep).json();
  await p.waitForTimeout(2000);
  const ecran = await p.evaluate(() => {
    const c = Ext.getCmp('repriseActivite'); const visible = c && c.up('panel').isVisible(true);
    const v = (k) => { const d = c && c.getEl() ? c.getEl().dom.querySelector('[data-recap="' + k + '"]') : null; return d ? d.textContent.trim() : null; };
    const o = {}; ['caTtc', 'achatsTtc', 'caHt', 'nbVentes', 'comptant', 'credit', 'tva', 'marge', 'totalCa', 'totalAchats', 'mention'].forEach((k) => { o[k] = v(k); });
    o.visible = visible; o.texte = c && c.getEl() ? c.getEl().dom.textContent : '';
    const ca = Ext.ComponentQuery.query('activitiessummary')[0].getEl().dom.querySelector('table.caTTCtable tr.cadata');
    o.caPrestige = ca ? ca.textContent : '';
    return o;
  });
  return { json: json.data[0], ecran };
}

/* ------------------------------------------------------------------ tableau de bord du pharmacien */
async function ouvrirTdb(p) {
  await ouvrirParComposant(p, 'tableauPhama');
  await p.waitForFunction(() => Ext.ComponentQuery.query('tableauPhama #rechercher').some((x) => x.isVisible(true)), null, { timeout: 60000 });
  await p.waitForTimeout(2000);
}
async function tdb(p, du, au) {
  await vues.saisirPeriode(p, 'tableauPhama #dtEnd', fr(du), fr(au));
  const rep = p.waitForResponse((r) => r.url().includes('/api/v1/tableau-board/tableau') && r.url().includes('dtStart=' + du), { timeout: 180000 });
  await vues.cliquer(p, 'tableauPhama #rechercher');
  const json = await (await rep).json();
  await p.waitForTimeout(2000);
  const ecran = await p.evaluate(() => {
    const b = Ext.ComponentQuery.query('tableauPhama #barreReprise')[0];
    const v = (k) => { const d = b && b.getEl() ? b.getEl().dom.querySelector('[data-tdb="' + k + '"]') : null; return d ? d.textContent.trim() : null; };
    const o = { visible: !!b && b.isVisible(true) };
    ['caTtc', 'achatsTtc', 'comptant', 'credit', 'totalCa', 'totalAchats', 'mention'].forEach((k) => { o[k] = v(k); });
    o.caNet = Ext.ComponentQuery.query('tableauPhama #montantNet')[0].getValue();
    o.achatNet = Ext.ComponentQuery.query('tableauPhama #montantAchat')[0].getValue();
    return o;
  });
  return { json, ecran };
}

(async () => {
  let sess, tableRenommee = false;
  /* droits des menus le temps du test (ajoutes seulement s'ils manquent, retires a la fin) */
  const droits = ['P_SM_REPRISE_HISTORIQUE', 'P_SM_ACTIVITIESSUM', 'P_SM_BALANCE_SALECASH', 'P_SM_PHARMDASHBOARD'].map((d) => privilegeEssai(q, exec, ENV_E2E.LOGIN, d));
  /* preference du tableau de bord (annee de la courbe) : le clic sur une annee l'enregistre ; remise a l'identique */
  const prefSql = "FROM t_preference_utilisateur WHERE lg_USER_ID = '" + A.ADMIN + "' AND str_CLE = 'tableau-bord'";
  const prefAvant = q('SELECT COUNT(*) ' + prefSql) === '1' ? q('SELECT txt_VALEUR ' + prefSql) : null;
  const remettrePref = () => {
    if (prefAvant === null) { exec('DELETE ' + prefSql); } else { exec("UPDATE t_preference_utilisateur SET txt_VALEUR = '" + prefAvant.replace(/'/g, "''") + "' WHERE lg_USER_ID = '" + A.ADMIN + "' AND str_CLE = 'tableau-bord'"); }
  };
  const reglagesAvant = { saisie: parametre('KEY_REPRISE_SAISIE'), partielle: parametre('KEY_REPRISE_PERIODE_PARTIELLE') };
  const tableOk = q("SELECT COUNT(*) FROM information_schema.COLUMNS WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 't_historique_externe' AND COLUMN_NAME = 'comptant_ttc'") === '1';
  try {
    droits.forEach((d) => d.accorder());
    const pc = (n, c, d) => { ok(n, c, d); return !!c; };
    const pre = [
      pc('Précondition : migration V9.2.2 passée (colonnes détaillées, deux réglages)', tableOk && !!reglagesAvant.saisie && !!reglagesAvant.partielle, JSON.stringify(reglagesAvant)),
      pc('Précondition : premier mois de ventes Prestige connu', !!BASC, BASC),
      pc('Précondition : les mois du test sont libres (sinon arrêt : un mois déjà repris n\'est jamais écrasé ni retiré)',
        tableOk && q(`SELECT COUNT(*) FROM t_historique_externe WHERE mois IN (${CAS.map((c) => `'${c.mois}'`).join(',')})`) === '0')];
    if (pre.some((x) => !x)) { throw new Error('PRECONDITION'); }
    const ventesAvant = q('SELECT COUNT(*) FROM t_preenregistrement'), mvtAvant = q('SELECT COUNT(*) FROM hmvtproduit');
    const lignesAvant = q('SELECT COUNT(*) FROM t_historique_externe');

    sess = await A.connecter();
    const { p, api } = sess;
    const dialogues = [];
    p.on('dialog', (d) => { dialogues.push(d.message()); d.dismiss().catch(() => {}); });
    await p.waitForFunction(() => { const n = Ext.ComponentQuery.query('navigation')[0]; return n && n.getStore().getRootNode().childNodes.length > 0 && !n.getStore().isLoading(); }, null, { timeout: 120000 });

    const P_SANS = [`${AV}-05-01`, `${AV}-06-30`], P_BASC = [`${BASC}-01`, fin(BASC)], P_COUPE = [`${AV}-05-15`, `${AV}-06-30`];
    /* totaux Prestige avant toute reprise (API des ecrans) */
    const prestigeAvant = {};
    for (const [nom, [du, au]] of [['sans', P_SANS], ['basc', P_BASC]]) {
      const b = await api('GET', `../api/v1/balance/balancesalecash?dtStart=${du}&dtEnd=${au}`);
      const r = await api('GET', `../api/v1/recap/activites?dt_start=${du}&dt_end=${au}`);
      const t = await api('GET', `../api/v1/tableau-board/tableau?dtStart=${du}&dtEnd=${au}`);
      prestigeAvant[nom] = { balance: JSON.stringify(b.metaData || {}), recap: JSON.stringify(Object.assign({}, r.data[0], { reprise: undefined })), tdb: JSON.stringify(t.metaData || {}) };
    }
    const evoAvant = {};
    for (const an of [AV, Number(BASC.slice(0, 4))]) { evoAvant[an] = await api('GET', `../api/v1/tableau-bord/evolution?annee=${an}&frais=1`); }

    /* 1. reglages par defaut et saisies */
    await p.setViewportSize({ width: 1280, height: 600 });
    await ouvrirReprise(p);
    const pos = await p.evaluate(() => ['saisieDetaillee', 'partielleProrata', 'btnEnregistrer'].map((id) => { const r = Ext.ComponentQuery.query('reprisehistorique #' + id)[0].getEl().dom.getBoundingClientRect(); return r.bottom <= 600 && r.right <= 1280; }));
    ok('1. À 1280 × 600, les réglages et « Enregistrer » sont visibles sans défilement', pos.every(Boolean), JSON.stringify(pos));
    let rg = await reglagesEcran(p);
    if (!rg.simple) { await reglage(p, 'saisieSimple'); }
    if (!rg.nonCompte) { await reglage(p, 'partielleNonCompte'); }
    rg = await reglagesEcran(p);
    ok('1. Réglages : Simple et Non compté enfoncés, champs et colonnes détaillés masqués', rg.simple && !rg.detaillee && rg.nonCompte && !rg.prorata && !rg.detailVisible && !rg.colonne, JSON.stringify(rg));
    ok('1. Base : KEY_REPRISE_SAISIE = SIMPLE, KEY_REPRISE_PERIODE_PARTIELLE = NON_COMPTE', parametre('KEY_REPRISE_SAISIE') === 'SIMPLE' && parametre('KEY_REPRISE_PERIODE_PARTIELLE') === 'NON_COMPTE');
    for (const c of CAS) {
      await saisirMois(p, c);
      const r = await enregistrer(p);
      if (r.corps && r.corps.success) { ecrits.add(c.mois); }
      ok(`1. ${c.mois} enregistré (confirmation dans le bouton)`, /Confirmer/i.test(r.arme) && r.corps && r.corps.success === true, r.arme + ' | ' + JSON.stringify(r.corps));
    }

    /* 2. balance vente / caisse */
    await p.setViewportSize({ width: 1500, height: 900 });
    await ouvrirBalance(p);
    const verifierBalance = async (nom, du, au, prorata, prestigeRef) => {
      const { json, ecran } = await balance(p, du, au);
      const r = json.reprise || {};
      const caBase = attenduBase(du, au, prorata, 'ca_ttc') || 0, achBase = attenduBase(du, au, prorata, 'achats_ttc') || 0;
      const resume = json.metaData || {};
      ok(`2. Balance ${nom} : API = base (CA ${caBase}, achats ${achBase}), total = Prestige + repris`,
        r.caTtc === caBase && r.achatsTtc === achBase && r.totalCa === (resume.montantNet || 0) + caBase && r.totalAchats === (resume.montantAchat || 0) + achBase, JSON.stringify(r));
      if (prestigeRef) {
        ok(`2. Balance ${nom} : totaux Prestige identiques avant et après la reprise`, JSON.stringify(resume) === prestigeRef, JSON.stringify(resume).slice(0, 200));
      }
      if (caBase || achBase) {
        ok(`2. Balance ${nom} : ligne « Repris d'un autre logiciel » à l'écran = API (brut et net TTC)`,
          !!ecran.repris && /Repris d.un autre logiciel/.test(ecran.repris[0]) && nombre(ecran.repris[2]) === caBase && nombre(ecran.repris[4]) === caBase, JSON.stringify(ecran.repris));
        ok(`2. Balance ${nom} : ligne « PRESTIGE + REPRIS » à l'écran = TOTAL Prestige + repris`,
          !!ecran.total && nombre(ecran.total[4]) === r.totalCa && nombre(ecran.total[2]) === (resume.montantTTC || 0) + caBase, JSON.stringify(ecran.total));
        ok(`2. Balance ${nom} : achats repris et Prestige + repris à l'écran = API`, nombre(ecran.achats) === achBase && nombre(ecran.achatsTotal) === r.totalAchats, ecran.achats + ' / ' + ecran.achatsTotal);
        if (ecran.totalPrestige) {
          ok(`2. Balance ${nom} : la ligne TOTAL Prestige reste celle de Prestige`, nombre(ecran.totalPrestige[4]) === (resume.montantNet || 0), JSON.stringify(ecran.totalPrestige));
        }
      }
      return { json, ecran, r };
    };
    await verifierBalance('mois entiers sans vente Prestige', P_SANS[0], P_SANS[1], false, prestigeAvant.sans.balance);
    const bB = await verifierBalance('mois du basculement (ventes Prestige + repris)', P_BASC[0], P_BASC[1], false, prestigeAvant.basc.balance);
    ok('2. Balance du mois du basculement : des ventes Prestige existent (jeu varié)', (bB.json.metaData || {}).montantNet > 0, (bB.json.metaData || {}).montantNet);
    {
      const t = await pdfBalance(p), m = bB.json.metaData;
      const attendu = `PRESTIGE + REPRIS ${nfr(m.nbreVente + M3.nbVentes)} ${nfr(m.montantTTC + M3.caTtc)} ${nfr(m.montantRemise)} ${nfr(bB.json.reprise.totalCa)}`;
      ok('2. PDF de la balance du mois du basculement = écran : ligne reprise, total Prestige + repris, achats', t.includes(`Repris d'un autre logiciel ${M3.nbVentes} ${nfr(M3.caTtc)} ${nfr(M3.caTtc)}`)
        && t.includes(attendu) && t.includes(`Achats repris ${nfr(M3.achatsTtc)} Achats Prestige + repris ${nfr(bB.json.reprise.totalAchats)}`), attendu + ' | ' + (t.match(/Repris d.un autre logiciel.{0,160}/) || [''])[0]);
    }
    ok('2. Balance du mois du basculement : nombre de ventes Prestige + repris = ventes Prestige + ventes reprises', nombre(bB.ecran.total && bB.ecran.total[1]) === (bB.json.metaData.nbreVente || 0) + M3.nbVentes, JSON.stringify(bB.ecran.total));
    const bC = await verifierBalance('période qui coupe un mois (non compté)', P_COUPE[0], P_COUPE[1], false);
    ok('2. Balance coupée : seul le mois entier est compté ; le mois coupé est signalé « Non compté »',
      bC.r.caTtc === M2.caTtc && JSON.stringify(bC.r.moisPartiels) === JSON.stringify([M1.mois]) && !!bC.ecran.mention && /Non compt/.test(bC.ecran.mention[0]) && bC.ecran.mention[0].includes(M1.mois), JSON.stringify(bC.ecran.mention));
    {
      const t = await pdfBalance(p);
      ok('2. PDF de la balance coupée = écran : mois de juin seul, mai signalé « Non compté »', t.includes(`Repris d'un autre logiciel ${nfr(M2.caTtc)} ${nfr(M2.caTtc)}`) && t.includes(`Non compté (mois partiel) : ${M1.mois}`), (t.match(/Repris d.un autre logiciel.{0,200}/) || [''])[0]);
    }
    const bS = await balance(p, P_SANS[0], P_SANS[1]);
    ok('2. Saisie simple : comptant, crédit, marge et TVA vides (API) et absents de l\'écran', ['comptant', 'credit', 'marge', 'tva'].every((k) => bS.json.reprise[k] === null) && !bS.ecran.comptant && bS.ecran.marge === null, JSON.stringify(bS.json.reprise));
    ok('2. Champ facultatif : nombre de ventes vide quand un mois compté ne le porte pas', bS.json.reprise.nbVentes === null && nombre(bS.ecran.repris[1]) === null, JSON.stringify(bS.ecran.repris));

    /* 2. recapitulatif d'activite */
    await ouvrirRecap(p);
    for (const [nom, [du, au], ref] of [['mois entiers', P_SANS, prestigeAvant.sans.recap], ['mois du basculement', P_BASC, prestigeAvant.basc.recap]]) {
      const { json, ecran } = await recap(p, du, au);
      const r = json.reprise || {};
      const caBase = attenduBase(du, au, false, 'ca_ttc'), achBase = attenduBase(du, au, false, 'achats_ttc');
      ok(`2. Récapitulatif ${nom} : API = base, total = CA TTC Prestige + repris`, r.caTtc === caBase && r.achatsTtc === achBase && r.totalCa === r.prestigeCa + caBase && r.totalAchats === r.prestigeAchats + achBase
        && nombre(json.montTTC) === r.prestigeCa, JSON.stringify(r));
      ok(`2. Récapitulatif ${nom} : chiffres Prestige identiques avant et après la reprise`, JSON.stringify(Object.assign({}, json, { reprise: undefined })) === ref);
      ok(`2. Récapitulatif ${nom} : bloc « Repris d'un autre logiciel » à l'écran = API (CA, achats, Prestige + repris)`, ecran.visible && nombre(ecran.caTtc) === caBase && nombre(ecran.achatsTtc) === achBase
        && nombre(ecran.totalCa) === r.totalCa && nombre(ecran.totalAchats) === r.totalAchats, JSON.stringify(ecran));
      ok(`2. Récapitulatif ${nom} : saisie simple, comptant / crédit / marge / TVA absents`, ecran.comptant === null && ecran.marge === null);
    }
    const rc = await recap(p, `${AV}-05-01`, `${AV}-05-31`);
    ok('2. Récapitulatif de mai : CA HT et nombre de ventes repris affichés (mois qui les porte)', nombre(rc.ecran.caHt) === M1.caHt && nombre(rc.ecran.nbVentes) === M1.nbVentes, JSON.stringify(rc.ecran));
    const rv = await recap(p, `${AV - 3}-01-01`, `${AV - 3}-01-31`);
    ok('2. Récapitulatif sans mois repris : bloc masqué', !rv.ecran.visible && rv.json.reprise.present === false);

    /* 2. tableau de bord du pharmacien */
    await ouvrirTdb(p);
    for (const [nom, [du, au], ref] of [['mois entiers', P_SANS, prestigeAvant.sans.tdb], ['mois du basculement', P_BASC, prestigeAvant.basc.tdb]]) {
      const { json, ecran } = await tdb(p, du, au);
      const r = json.reprise || {}, meta = json.metaData || {};
      const caBase = attenduBase(du, au, false, 'ca_ttc'), achBase = attenduBase(du, au, false, 'achats_ttc');
      ok(`2. Tableau de bord ${nom} : API = base, total = CA NET / ACHAT NET Prestige + repris`, r.caTtc === caBase && r.achatsTtc === achBase
        && r.totalCa === (meta.montantNet || 0) + caBase && r.totalAchats === (meta.montantAchat || 0) + achBase, JSON.stringify(r));
      ok(`2. Tableau de bord ${nom} : totaux Prestige identiques avant et après la reprise`, JSON.stringify(meta) === ref);
      ok(`2. Tableau de bord ${nom} : ligne reprise à l'écran = API ; CA NET Prestige inchangé`, ecran.visible && nombre(ecran.caTtc) === caBase && nombre(ecran.achatsTtc) === achBase
        && nombre(ecran.totalCa) === r.totalCa && nombre(ecran.totalAchats) === r.totalAchats && Number(ecran.caNet || 0) === (meta.montantNet || 0), JSON.stringify(ecran));
    }

    /* 2. courbe du tableau de bord (accueil) */
    for (const an of [AV, Number(BASC.slice(0, 4))]) {
      const e = await api('GET', `../api/v1/tableau-bord/evolution?annee=${an}&frais=1`);
      const attendu = Array.from({ length: 12 }, (x, i) => Number(q(`SELECT IFNULL(SUM(ca_ttc), 0) FROM t_historique_externe WHERE mois = '${an}-${String(i + 1).padStart(2, '0')}'`)));
      ok(`2. Courbe ${an} : CA repris mois par mois = base ; série Prestige inchangée`, JSON.stringify(e.reprisMois) === JSON.stringify(attendu)
        && JSON.stringify(e.mois) === JSON.stringify(evoAvant[an].mois), JSON.stringify(e.reprisMois));
    }
    {
      /* accueil dans un nouvel onglet du meme navigateur */
      const p = await sess.p.context().newPage();
      p.on('pageerror', (e) => sess.erreurs.push(String(e.message)));
      p.on('dialog', (d) => { dialogues.push(d.message()); d.dismiss().catch(() => {}); });
      /* session deja ouverte : l'accueil s'ouvre directement, comme un nouvel onglet de l'utilisateur connecte */
      await p.goto(vues.BASE + '/general/', { waitUntil: 'domcontentloaded' });
      await p.waitForFunction(() => window.Ext && window.testextjs && testextjs.app, null, { timeout: 240000 });
      const carte = await p.waitForFunction(() => { const t = Ext.ComponentQuery.query('tableaubord')[0]; return t && t.donneesEvolution; }, null, { timeout: 120000 }).then(() => true).catch(() => false);
      if (carte) {
        const btn = p.locator(`[data-seg="annee"] button[data-v="${AV}"]`).first();
        if (await btn.count()) {
          const rep = p.waitForResponse((r) => r.url().includes('tableau-bord/evolution') && r.url().includes('annee=' + AV), { timeout: 60000 }).catch(() => null);
          await btn.click(); await rep; await p.waitForTimeout(1500);
          const leg = await p.evaluate(() => { const c = Ext.ComponentQuery.query('tableaubord')[0].corps('evolution'); const l = c.querySelector('[data-tb="legendeRepris"]');
            return { texte: l ? l.textContent : null, total: l ? Number(l.querySelector('[data-repris]').getAttribute('data-repris')) : null, points: c.querySelectorAll('circle[data-tb="repris"]').length }; });
          ok(`2. Courbe ${AV} à l'écran : légende « Repris d'un autre logiciel : 2 mois », total = base, deux points orange`, /2 mois/.test(leg.texte || '') && leg.total === M1.caTtc + M2.caTtc && leg.points === 2, JSON.stringify(leg));
        } else {
          ok(`2. Courbe à l'écran : bouton de l'année ${AV} présent`, false);
        }
      } else {
        ok('2. Courbe à l\'écran : carte « Évolution du chiffre d\'affaires » affichée pour ce compte', false);
      }
      await p.waitForTimeout(1000);
      await p.close();
      remettrePref();
      ok('2. Courbe : la préférence d\'année du tableau de bord est remise comme avant le test', (q('SELECT COUNT(*) ' + prefSql) === '1' ? q('SELECT txt_VALEUR ' + prefSql) : null) === prefAvant);
    }

    /* 2b. retour Codex du 29/12 : la reprise vaut pour l'officine entiere ; ni depot, ni carnet ne la recoivent */
    {
      const d = `dtStart=${P_BASC[0]}&dtEnd=${P_BASC[1]}`;
      const autres = {
        depot: await api('GET', `../api/v1/balance/balancesalecashdepot?${d}&emplacementId=ZZE2E-DEPOT`),
        carnet: await api('GET', `../api/v1/balance/balancesalecash/carnet?${d}`),
        carnetDepot: await api('GET', `../api/v1/balance/balancesalecash/carnet-depot?${d}`),
        tableauCarnet: await api('GET', `../api/v1/tableau-board/carnet?${d}`)
      };
      ok('2b. Balance d\'un dépôt, carnet, carnet-dépôt, tableau carnet : réponse normale, sans part reprise', Object.values(autres).every((j) => j.http === 200 && j.reprise === undefined),
        JSON.stringify(Object.entries(autres).map(([k, j]) => [k, j.http, j.reprise ? j.reprise.caTtc : 'absente'])));
    }
    /* 2c. retour Codex du 29/12 : lecture de la reprise en erreur (table absente) : ecrans Prestige intacts */
    {
      const an = Number(BASC.slice(0, 4)), d = `dtStart=${P_BASC[0]}&dtEnd=${P_BASC[1]}`;
      exec('RENAME TABLE t_historique_externe TO t_historique_externe_zze2e');
      tableRenommee = true;
      try {
        const b = await api('GET', `../api/v1/balance/balancesalecash?${d}`);
        const r = await api('GET', `../api/v1/recap/activites?dt_start=${P_BASC[0]}&dt_end=${P_BASC[1]}`);
        const t = await api('GET', `../api/v1/tableau-board/tableau?${d}`);
        const e = await api('GET', `../api/v1/tableau-bord/evolution?annee=${an}&frais=1`);
        ok('2c. Reprise illisible : balance HTTP 200, totaux Prestige identiques, reprise signalée en erreur', b.http === 200 && JSON.stringify(b.metaData || {}) === prestigeAvant.basc.balance && b.reprise && b.reprise.erreur === true, JSON.stringify([b.http, b.reprise, b.brut]));
        ok('2c. Reprise illisible : récapitulatif HTTP 200, chiffres Prestige identiques', r.http === 200 && r.data && JSON.stringify(Object.assign({}, r.data[0], { reprise: undefined })) === prestigeAvant.basc.recap, JSON.stringify([r.http, r.brut]));
        ok('2c. Reprise illisible : tableau du pharmacien HTTP 200, totaux Prestige identiques', t.http === 200 && JSON.stringify(t.metaData || {}) === prestigeAvant.basc.tdb, JSON.stringify([t.http, t.brut]));
        ok('2c. Reprise illisible : courbe HTTP 200, série Prestige identique', e.http === 200 && JSON.stringify(e.mois) === JSON.stringify(evoAvant[an].mois), JSON.stringify([e.http, e.brut]));
      } finally {
        exec('RENAME TABLE t_historique_externe_zze2e TO t_historique_externe');
        tableRenommee = false;
      }
    }

    /* 3. prorata */
    await ouvrirReprise(p);
    let x = await reglage(p, 'partielleProrata');
    ok('3. Réglage « Prorata » : confirmation dans le bouton, enregistré, en base', /Confirmer/i.test(x.arme) && x.corps && x.corps.success && parametre('KEY_REPRISE_PERIODE_PARTIELLE') === 'PRORATA', x.arme + ' | ' + JSON.stringify(x.corps));
    await ouvrirBalance(p);
    const bP = await balance(p, P_COUPE[0], P_COUPE[1]);
    const prorata = Math.round(M1.caTtc * 17 / 31) + M2.caTtc;
    ok('3. Balance coupée au prorata : CA = mai × 17/31 + juin (arrondi à l\'unité), = base, « estimé »', bP.json.reprise.caTtc === prorata && prorata === attenduBase(P_COUPE[0], P_COUPE[1], true, 'ca_ttc')
      && bP.json.reprise.estime === true && /estim/i.test(bP.ecran.repris[0]) && nombre(bP.ecran.repris[4]) === prorata && /Estim/.test(bP.ecran.mention[0]), JSON.stringify(bP.ecran.repris) + JSON.stringify(bP.ecran.mention));

    /* 4. saisie detaillee */
    await ouvrirReprise(p);
    x = await reglage(p, 'saisieDetaillee');
    rg = await reglagesEcran(p);
    ok('4. Réglage « Détaillée » : enregistré, champs et colonnes détaillés affichés', x.corps && x.corps.success && parametre('KEY_REPRISE_SAISIE') === 'DETAILLEE' && rg.detaillee && rg.detailVisible && rg.colonne, JSON.stringify(rg));
    const avantRefus = q(`SELECT CONCAT_WS('|', ca_ttc, IFNULL(comptant_ttc, 'vide'), IFNULL(credit_ttc, 'vide')) FROM t_historique_externe WHERE mois = '${M2.mois}'`);
    await saisirMois(p, M2, Object.assign({}, DET, { credit: DET.credit + 7 }));
    let e = await enregistrer(p);
    ok('4. Refus : comptant + crédit différent du CA TTC, message dans la page, rien d\'écrit', e.corps && e.corps.success === false && /Comptant \+ crédit/.test(await messageReprise(p))
      && q(`SELECT CONCAT_WS('|', ca_ttc, IFNULL(comptant_ttc, 'vide'), IFNULL(credit_ttc, 'vide')) FROM t_historique_externe WHERE mois = '${M2.mois}'`) === avantRefus, JSON.stringify(e.corps));
    await saisirMois(p, M2, DET);
    e = await enregistrer(p);
    ok('4. Détail de juin enregistré ; base = saisie', e.corps && e.corps.success === true
      && q(`SELECT CONCAT_WS('|', comptant_ttc, credit_ttc, marge, tva) FROM t_historique_externe WHERE mois = '${M2.mois}'`) === [DET.comptant, DET.credit, DET.marge, DET.tva].join('|'), JSON.stringify(e.corps));
    const g = await p.evaluate((m) => (Ext.ComponentQuery.query('reprisehistorique #grille')[0].getStore().findRecord('mois', m) || { data: {} }).data, M2.mois);
    ok('4. Grille : comptant, crédit, marge, TVA de juin = base', g.comptant === DET.comptant && g.credit === DET.credit && g.marge === DET.marge && g.tva === DET.tva, JSON.stringify(g));
    await ouvrirBalance(p);
    const bD = await balance(p, `${AV}-06-01`, `${AV}-06-30`);
    ok('4. Balance de juin (détaillée) : lignes « dont comptant » et « dont crédit » = API = base', bD.json.reprise.comptant === DET.comptant && bD.json.reprise.credit === DET.credit
      && nombre(bD.ecran.comptant && bD.ecran.comptant[4]) === DET.comptant && nombre(bD.ecran.credit && bD.ecran.credit[4]) === DET.credit, JSON.stringify([bD.ecran.comptant, bD.ecran.credit]));
    ok('4. Balance de juin : marge et TVA reprises à l\'écran = base', nombre(bD.ecran.marge) === DET.marge && nombre(bD.ecran.tva) === DET.tva, bD.ecran.marge + ' / ' + bD.ecran.tva);
    {
      const t = await pdfBalance(p);
      ok('4. PDF de la balance de juin (détaillée) = écran : dont comptant, dont crédit, marge et TVA reprises', t.includes(`dont comptant ${nfr(DET.comptant)}`) && t.includes(`dont crédit ${nfr(DET.credit)}`)
        && t.includes(`Marge reprise ${nfr(DET.marge)} TVA reprise ${nfr(DET.tva)}`), (t.match(/Repris d.un autre logiciel.{0,200}/) || [''])[0]);
    }
    const bD2 = await balance(p, P_SANS[0], P_SANS[1]);
    ok('4. Balance mai + juin : mai n\'a pas le détail, comptant / crédit / marge / TVA vides (pas de total faux)', ['comptant', 'credit', 'marge', 'tva'].every((k) => bD2.json.reprise[k] === null)
      && bD2.ecran.comptant && nombre(bD2.ecran.comptant[4]) === null, JSON.stringify(bD2.json.reprise));
    await ouvrirRecap(p);
    const rD = await recap(p, `${AV}-06-01`, `${AV}-06-30`);
    ok('4. Récapitulatif de juin (détaillé) : comptant, crédit, TVA, marge à l\'écran = API = base', nombre(rD.ecran.comptant) === DET.comptant && nombre(rD.ecran.credit) === DET.credit
      && nombre(rD.ecran.tva) === DET.tva && nombre(rD.ecran.marge) === DET.marge && rD.json.reprise.marge === DET.marge, JSON.stringify(rD.ecran));
    await ouvrirTdb(p);
    const tD = await tdb(p, `${AV}-06-01`, `${AV}-06-30`);
    ok('4. Tableau de bord de juin (détaillé) : comptant et crédit à l\'écran = base', nombre(tD.ecran.comptant) === DET.comptant && nombre(tD.ecran.credit) === DET.credit, JSON.stringify(tD.ecran));

    /* 5. retour a la saisie simple */
    await ouvrirReprise(p);
    x = await reglage(p, 'saisieSimple');
    rg = await reglagesEcran(p);
    ok('5. Retour à « Simple » : champs et colonnes détaillés masqués', x.corps && x.corps.success && !rg.detailVisible && !rg.colonne && parametre('KEY_REPRISE_SAISIE') === 'SIMPLE', JSON.stringify(rg));
    await saisirMois(p, Object.assign({}, M2, { achatsTtc: M2.achatsTtc + 1 }));
    e = await enregistrer(p);
    ok('5. Saisie simple, CA TTC inchangé : le détail est gardé', e.corps && e.corps.success && q(`SELECT CONCAT_WS('|', comptant_ttc, credit_ttc, marge, tva) FROM t_historique_externe WHERE mois = '${M2.mois}'`) === [DET.comptant, DET.credit, DET.marge, DET.tva].join('|'));
    await saisirMois(p, Object.assign({}, M2, { caTtc: M2.caTtc + 100 }));
    e = await enregistrer(p);
    ok('5. Saisie simple, CA TTC modifié : le détail (devenu faux) est vidé', e.corps && e.corps.success && q(`SELECT CONCAT_WS('|', IFNULL(comptant_ttc, 'vide'), IFNULL(credit_ttc, 'vide'), IFNULL(marge, 'vide'), IFNULL(tva, 'vide')) FROM t_historique_externe WHERE mois = '${M2.mois}'`) === 'vide|vide|vide|vide');
    const apiS = await api('GET', `../api/v1/balance/balancesalecash?dtStart=${AV}-06-01&dtEnd=${AV}-06-30`);
    ok('5. Saisie simple : la balance n\'envoie plus de détail ; CA repris = nouveau CA', apiS.reprise.comptant === null && apiS.reprise.caTtc === M2.caTtc + 100, JSON.stringify(apiS.reprise));
    const refus = await api('POST', '../api/v1/reprise-historique/reglages', { saisie: 'TOUT' });
    ok('5. Réglage invalide refusé par l\'API, rien de changé', refus.success === false && parametre('KEY_REPRISE_SAISIE') === 'SIMPLE');

    /* 6. bilan */
    for (const m of [...ecrits]) {
      const r = await api('DELETE', '../api/v1/reprise-historique/' + m);
      if (r.success) { ecrits.delete(m); }
    }
    await api('POST', '../api/v1/reprise-historique/reglages', { saisie: reglagesAvant.saisie, periodePartielle: reglagesAvant.partielle });
    ok('6. Bilan : t_historique_externe revenue à l\'avant, réglages remis', q('SELECT COUNT(*) FROM t_historique_externe') === lignesAvant
      && parametre('KEY_REPRISE_SAISIE') === reglagesAvant.saisie && parametre('KEY_REPRISE_PERIODE_PARTIELLE') === reglagesAvant.partielle);
    ok('6. Bilan : aucune vente, aucun mouvement de stock', q('SELECT COUNT(*) FROM t_preenregistrement') === ventesAvant && q('SELECT COUNT(*) FROM hmvtproduit') === mvtAvant);
    const bF = await api('GET', `../api/v1/balance/balancesalecash?dtStart=${P_BASC[0]}&dtEnd=${P_BASC[1]}`);
    ok('6. Bilan : la balance du mois du basculement revient sans part reprise, totaux Prestige identiques', bF.reprise.present === false && JSON.stringify(bF.metaData || {}) === prestigeAvant.basc.balance);
    ok('6. Aucune fenêtre surgissante', dialogues.length === 0 && !(await p.evaluate(() => Ext.ComponentQuery.query('messagebox{isVisible()}').length)), dialogues.join(' | '));
    ok('6. Aucune erreur JavaScript', sess.erreurs.length === 0, sess.erreurs.join(' | '));
  } catch (e) {
    if (e.message !== 'PRECONDITION') { ok('Exécution sans exception', false, e.stack); }
  } finally {
    /* nettoyage : seulement ce que le test a ecrit, et les reglages d'avant ; chaque etape protegee des autres */
    const etape = (f) => { try { f(); } catch (e) { ok('Nettoyage sans erreur', false, e.message); } };
    if (tableRenommee) { etape(() => exec('RENAME TABLE t_historique_externe_zze2e TO t_historique_externe')); }
    for (const m of [...ecrits]) { etape(() => exec(`DELETE FROM t_historique_externe WHERE mois = '${m}'`)); }
    if (reglagesAvant.saisie) { etape(() => exec(`UPDATE t_parameters SET str_VALUE = '${reglagesAvant.saisie}' WHERE str_KEY = 'KEY_REPRISE_SAISIE'`)); }
    if (reglagesAvant.partielle) { etape(() => exec(`UPDATE t_parameters SET str_VALUE = '${reglagesAvant.partielle}' WHERE str_KEY = 'KEY_REPRISE_PERIODE_PARTIELLE'`)); }
    droits.forEach((d) => etape(() => d.reprendre()));
    etape(remettrePref);
    if (sess) { await sess.b.close().catch(() => {}); }
    /* retour Codex du 29/12 : un FAIL rend le test bloquant (code de sortie non nul) */
    process.exitCode = A.bilan() ? 1 : 0;
  }
})();
