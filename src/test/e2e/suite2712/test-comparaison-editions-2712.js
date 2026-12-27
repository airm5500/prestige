/* SUITE DU PLAN DU 27/12, POINT 2 : ANCIEN ET NOUVEAU PDF, DONNEE PAR DONNEE (lecture seule).
 *
 * L'ancienne et la nouvelle adresse sont dans la meme application. Pour chaque etat, les deux PDF sont demandes avec les
 * memes filtres, puis compares : memes lignes, dans le meme ordre ; sur chaque ligne, tous les nombres de l'ancien sont
 * dans le nouveau ; hors des lignes, tous les grands nombres (totaux) de l'ancien sont dans le nouveau. Le nouveau PDF
 * doit s'afficher en moins de 15 s. Aucune donnee nominative n'est affichee : seulement des comptes et des nombres.
 * ETATS=nom,nom : seulement ces etats. */
const fs = require('fs'), os = require('os'), path = require('path');
const { execFileSync } = require('child_process');
const { chromium } = require('playwright-core');
const ENV_E2E = require('../outils/poste');
const BASE = process.env.BASE || 'http://localhost:8080/prestige';
const res = [];
const ok = (n, c, d) => { res.push(!!c); console.log((c ? 'PASS' : 'FAIL') + '  ' + n + (d ? '  [' + String(d).slice(0, 700) + ']' : '')); };
const q = (s) => execFileSync('mariadb', [...ENV_E2E.MARIADB, '--default-character-set=utf8mb4', ENV_E2E.BASE, '-sN', '-e', s], { encoding: 'utf8', maxBuffer: 1 << 28 }).trim();
const un = (s) => q(s + ' LIMIT 1').split(/\r?\n/)[0].split('\t');
/* ancien etat sans modele dans REPORTS : rien a comparer */
const ANCIENS_EN_PANNE = /^inventaire-reserve-(comptage-agent|alerte)/;
const TMP = fs.mkdtempSync(path.join(os.tmpdir(), 'e2e-editions-'));
const E = encodeURIComponent;

const jour = (j) => new Date(Date.parse(j) - 0).toISOString().slice(0, 10);
const DERNIER = q("SELECT DATE(MAX(dt_UPDATED)) FROM t_preenregistrement WHERE str_STATUT = 'is_Closed' AND b_IS_CANCEL = 0 AND int_PRICE > 0");
const avant = (n) => jour(Date.parse(DERNIER) - n * 86400000);

/* etat : [nom, ancienne adresse, nouvelle adresse, options] */
const ETATS = [];
const ajouter = (nom, ancien, nouveau, o) => ETATS.push({ nom, ancien, nouveau, o: o || {} });
const W = '../webservices/', N = '../api/v1/editions/';

const sug = un("SELECT lg_SUGGESTION_ORDER_ID FROM t_suggestion_order_details GROUP BY 1 ORDER BY COUNT(*) DESC")[0];
if (sug) { ajouter('suggestion', W + 'sm_user/suggerercde/ws_generate_pdf.jsp?lg_SUGGESTION_ORDER_ID=' + E(sug), N + 'suggestion/' + E(sug)); }
const ret = un("SELECT lg_RETOUR_FRS_ID FROM t_retour_fournisseur_detail WHERE str_STATUT = 'enable' GROUP BY 1 ORDER BY COUNT(*) DESC")[0];
if (ret) { ajouter('retour', W + 'commandemanagement/retourfournisseur/ws_generate_pdf.jsp?lg_RETOUR_FRS_ID=' + E(ret), N + 'retour-fournisseur/' + E(ret)); }
for (const cat of ['RESERVE', 'RAYON']) {
  const s = un("SELECT s.lg_SUGGESTION_RESERVE_ID FROM t_suggestion_reserve s JOIN t_suggestion_reserve_detail d ON d.lg_SUGGESTION_RESERVE_ID = s.lg_SUGGESTION_RESERVE_ID"
    + " WHERE s.str_CATEGORIE " + (cat === 'RESERVE' ? "= 'RESERVE'" : "<> 'RESERVE'") + " GROUP BY 1 ORDER BY SUM(d.str_ETAT IS NOT NULL) DESC, COUNT(*) DESC")[0];
  if (s) {
    for (const mode of ['suggestion', 'compte_rendu']) {
      ajouter('suggestion-reserve-' + cat + '-' + mode, W + 'stockmanagement/reserve/ws_generate_pdf_suggestion.jsp?mode=' + mode + '&id=' + E(s), N + 'suggestion-reserve/' + E(s) + '?mode=' + mode);
    }
  }
}
const ventes = q("SELECT p.lg_PREENREGISTREMENT_ID FROM t_preenregistrement p JOIN t_preenregistrement_detail d ON d.lg_PREENREGISTREMENT_ID = p.lg_PREENREGISTREMENT_ID"
  + " JOIN t_famille f ON f.lg_FAMILLE_ID = d.lg_FAMILLE_ID JOIN t_code_tva c ON c.lg_CODE_TVA_ID = f.lg_CODE_TVA_ID WHERE p.str_STATUT = 'is_Closed' AND p.b_IS_CANCEL = 0 AND p.int_PRICE > 0"
  + " AND p.dt_UPDATED >= '" + avant(60) + "' GROUP BY 1 ORDER BY COUNT(DISTINCT c.int_VALUE) DESC, (MAX(p.int_PRICE_REMISE) > 0) DESC, COUNT(*) DESC LIMIT 3").split(/\r?\n/).filter(Boolean);
ventes.forEach((v, i) => ajouter('facture-' + (i + 1), W + 'sm_user/detailsvente/ws_generate_facture_pdf.jsp?lg_PREENREGISTREMENT_ID=' + E(v), N + 'facture-vente/' + E(v)));
q("SELECT p.lg_PREENREGISTREMENT_ID FROM t_preenregistrement p JOIN t_preenregistrement_detail d ON d.lg_PREENREGISTREMENT_ID = p.lg_PREENREGISTREMENT_ID WHERE p.str_STATUT = 'devis'"
  + " GROUP BY 1 ORDER BY (MAX(p.int_PRICE_REMISE) > 0) DESC, COUNT(*) DESC LIMIT 2").split(/\r?\n/).filter(Boolean).forEach((v, i) => {
  ajouter('proforma-' + (i + 1), '../FacturePdfServlet?mode=DEVIS&venteId=' + E(v), N + 'proforma/' + E(v));
  ajouter('proforma-facture-' + (i + 1), '../FacturePdfServlet?mode=DEVIS_FACTURE&format=PDF&venteId=' + E(v), N + 'proforma-facture/' + E(v));
});
const PER = 'dtStart=' + avant(30) + '&dtEnd=' + DERNIER;
const AV = PER + '&hEnd=23:59&hStart=00:00&typeVenteId=&caissierId=';
ajouter('avoirs-en-cours', '../BalancePdfServlet?mode=UNITES_AVOIRS&query=&' + AV + '&statutAvoir=EN_COURS', N + 'avoirs?query=&' + AV + '&statutAvoir=EN_COURS', { cle: /^\s*(\d{8,}\S*|\d{6}_\d+)/ });
ajouter('avoirs-clotures', '../BalancePdfServlet?mode=UNITES_AVOIRS&query=&' + AV + '&statutAvoir=CLOTURE', N + 'avoirs?query=&' + AV + '&statutAvoir=CLOTURE', { cle: /^\s*(\d{8,}\S*|\d{6}_\d+)/ });
const CA = 'user=&startDate=' + avant(1) + '&endDate=' + DERNIER + '&startH=00:00&endH=23:59&reglement=';
ajouter('caisse', '../BalancePdfServlet?mode=LISTECAISSE_V2&' + CA, N + 'caisse?' + CA);
ajouter('caisse-especes', '../BalancePdfServlet?mode=LISTECAISSE_V2&' + CA + '1', N + 'caisse?' + CA + '1');
ajouter('bordereaux', '../SockServlet?mode=VENTE_TIERS_PAYANT&' + PER + '&query=&tiersPayantId=&groupeId=&typeTp=', N + 'bordereaux?' + PER + '&query=&tiersPayantId=&groupeId=&typeTp=');
ajouter('bordereaux-groupes', '../SockServlet?mode=VENTE_TIERS_PAYANT_GROUP&' + PER + '&query=&tiersPayantId=&groupeId=&typeTp=', N + 'bordereaux?parGroupe=true&' + PER + '&query=&tiersPayantId=&groupeId=&typeTp=');
const rayon = un("SELECT f.lg_ZONE_GEO_ID FROM t_famille f JOIN t_famille_stock s ON s.lg_FAMILLE_ID = f.lg_FAMILLE_ID AND s.lg_EMPLACEMENT_ID = '1' WHERE f.str_STATUT = 'enable' AND f.lg_ZONE_GEO_ID NOT IN ('', '1')"
  + " AND s.int_NUMBER_AVAILABLE > 0 GROUP BY 1 HAVING COUNT(*) BETWEEN 20 AND 400 ORDER BY COUNT(*) DESC")[0] || '';
const IN = PER + '&codeGrossiste=&codeRayon=' + rayon + '&query=&codeFamile=&stock=0&stockFiltre=ALL&nombreMois=0';
ajouter('invendus', '../DataReportingServlet?mode=ARTICLES_NON_VENDUES&' + IN, N + 'invendus?' + IN);
for (const g of ['', '0', '1', '2']) {
  const x = 'query=&codeGrossiste=&codeRayon=&codeFamile=&dtStart=' + avant(700) + '&dtEnd=' + DERNIER + '&groupby=' + g;
  ajouter('perimes-groupe-' + (g || 'aucun'), '../BalancePdfServlet?mode=SAISIE_PERIMES&' + x, N + 'perimes?' + x);
}
ajouter('clients', W + 'configmanagement/client/ws_generate_pdf.jsp?search_value=A&lg_TYPE_CLIENT_ID=', N + 'clients?search_value=A&lg_TYPE_CLIENT_ID=');
ajouter('clients-desactives', W + 'configmanagement/client/ws_generate_pdf.jsp?search_value=&lg_TYPE_CLIENT_ID=&str_STATUT=disable', N + 'clients?search_value=&lg_TYPE_CLIENT_ID=&str_STATUT=disable');
ajouter('tiers-payants', W + 'tierspayantmanagement/tierspayant/ws_generate_pdf.jsp?search_value=&lg_TYPE_TIERS_PAYANT_ID=', N + 'tiers-payants?search_value=&lg_TYPE_TIERS_PAYANT_ID=');
const tva = un('SELECT lg_CODE_TVA_ID FROM t_famille GROUP BY 1 ORDER BY COUNT(*) DESC LIMIT 1, 1')[0] || '';
for (const [n, x] of [['rayon', 'str_TYPE_TRANSACTION=ALL&lg_DCI_ID=&lg_ZONE_GEO_ID=' + rayon + '&stock_operator=&stock_value=&lg_CODE_TVA_ID=&titre_filtre=&search_value='],
  ['recherche', 'str_TYPE_TRANSACTION=ALL&lg_DCI_ID=&lg_ZONE_GEO_ID=&stock_operator=&stock_value=&lg_CODE_TVA_ID=&titre_filtre=&search_value=DOLI'],
  ['stock', 'str_TYPE_TRANSACTION=ALL&lg_DCI_ID=&lg_ZONE_GEO_ID=&stock_operator=MORE&stock_value=60&lg_CODE_TVA_ID=&titre_filtre=' + E('stock > 60') + '&search_value='],
  ['tva', 'str_TYPE_TRANSACTION=ALL&lg_DCI_ID=&lg_ZONE_GEO_ID=&stock_operator=&stock_value=&lg_CODE_TVA_ID=' + tva + '&titre_filtre=&search_value=CR'],
  ['reserve', 'str_TYPE_TRANSACTION=RESERVE&lg_DCI_ID=&lg_ZONE_GEO_ID=&stock_operator=&stock_value=&lg_CODE_TVA_ID=&titre_filtre=&search_value='],
  ['deconditionnes', 'str_TYPE_TRANSACTION=DECONDITIONNE&lg_DCI_ID=&lg_ZONE_GEO_ID=&stock_operator=&stock_value=&lg_CODE_TVA_ID=&titre_filtre=&search_value='],
  ['deconditionnables', 'str_TYPE_TRANSACTION=DECONDITION&lg_DCI_ID=&lg_ZONE_GEO_ID=&stock_operator=&stock_value=&lg_CODE_TVA_ID=&titre_filtre=&search_value='],
  ['sans-emplacement', 'str_TYPE_TRANSACTION=SANSEMPLACEMENT&lg_DCI_ID=&lg_ZONE_GEO_ID=&stock_operator=&stock_value=&lg_CODE_TVA_ID=&titre_filtre=&search_value=']]) {
  ajouter('articles-' + n, W + 'sm_user/famille/ws_generate_pdf.jsp?' + x, N + 'articles?' + x);
}
for (const type of ['emplacement', 'famille', 'grossiste', 'reserve', 'unitaire']) {
  const inv = un("SELECT i.lg_INVENTAIRE_ID FROM t_inventaire i JOIN t_inventaire_famille l ON l.lg_INVENTAIRE_ID = i.lg_INVENTAIRE_ID AND l.bool_INVENTAIRE = 1 WHERE LOWER(i.str_TYPE) = '" + type + "'"
    + " GROUP BY 1 HAVING COUNT(*) BETWEEN 2 AND 1500 ORDER BY COUNT(*) DESC")[0];
  if (!inv) { continue; }
  const base = 'lg_INVENTAIRE_ID=' + E(inv);
  for (const [n, x] of [['comptage', '&str_NAME_FILE=&showStock=true'], ['comptage-agent', '&str_NAME_FILE=&showStock=false'], ['final', '&str_NAME_FILE=final'], ['alerte', '&str_NAME_FILE=alerte&P_ALERTE=1&showStock=true']]) {
    ajouter('inventaire-' + type + '-' + n, W + 'stockmanagement/inventaire/ws_generate_pdf.jsp?' + base + x, N + 'inventaire?' + base + x, { alerteAncienne: n === 'alerte' });
  }
  if (type === 'emplacement' || type === 'reserve') {
    for (const t of ['ALL', 'MANQUANT', 'SURPLUS', 'MANQUANTSURPLUS', 'ALERTE', 'TOUCHE', 'NONTOUCHE']) {
      const x = base + '&str_TYPE=' + t + '&search_value=&lg_FAMILLEARTICLE_ID=&lg_ZONE_GEO_ID=&lg_GROSSISTE_ID=&lg_USER_ID=&showStock=' + (t === 'SURPLUS' ? 'false' : 'true');
      ajouter('inventaire-filtre-' + type + '-' + t, W + 'stockmanagement/inventaire/ws_generate_pdf_filtre.jsp?' + x, N + 'inventaire-filtre?' + x);
    }
  }
}

const CIPS = new Set(q('SELECT int_CIP FROM t_famille WHERE int_CIP IS NOT NULL').split(/\r?\n/).map((x) => x.trim()).filter(Boolean));
const CODES = {
  clients: new Set(q('SELECT str_CODE_INTERNE FROM t_client WHERE str_CODE_INTERNE IS NOT NULL').split(/\r?\n/).map((x) => x.trim()).filter((x) => x.length > 3)),
  tiers: new Set(q('SELECT str_CODE_ORGANISME FROM t_tiers_payant WHERE str_CODE_ORGANISME IS NOT NULL').split(/\r?\n/).map((x) => x.trim()).filter((x) => x.length > 2 && !/\s/.test(x)))
};
const net = (t) => t.replace(/[\u00a0\u202f]/g, ' ');
/* pied et en-tete de page : date d'edition, page, adresse de l'officine */
const BRUIT = /Imprim[eé]|\bPage \d|\bR\.?C\.?C?\b|\bC\.C\b|\bT[eé]l\b|\bCompte contrib|Registre|[EÉ]dit[eé] le|@|^\s*\d+\s*\/\s*\d+\s*$/i;
const jetons = (l) => net(l).trim().split(/\s{2,}/).filter(Boolean);
const nombres = (l) => (net(l).match(/-?\d{1,3}(?:[ .,]\d{3})+(?!\d)|-?\d+/g) || []).map((x) => x.replace(/[ .,]/g, ''));

function lire(fichier, nom) {
  const brut = execFileSync('pdftotext', ['-enc', 'UTF-8', '-layout', fichier, '-'], { encoding: 'utf8', maxBuffer: 1 << 28 });
  const cles = nom.startsWith('clients') ? CODES.clients : /tiers|bordereaux/.test(nom) ? CODES.tiers : CIPS;
  const lignes = [], hors = [];
  net(brut).split(/[\r\n\f]+/).forEach((l) => {
    if (!l.trim()) { return; }
    const mots = l.trim().split(/\s+/);
    const cle = nom.startsWith('caisse') ? (/^\d{2}\/\d{2}\b|\b\d{2}:\d{2}\b/.test(l) && mots.find((m) => /^\d{6,}|^[A-Z]*\d{4,}/.test(m))) || null
      : mots.slice(0, nom.startsWith('avoirs') ? 12 : 4).find((m) => cles.has(m)) || null;
    if (cle) { lignes.push({ cle, l, n: nombres(l.replace(cle, '  ')) }); } else if (!BRUIT.test(l)) { hors.push(l); }
  });
  return { brut, lignes, hors };
}

(async () => {
  const choisis = process.env.ETATS ? process.env.ETATS.split(',') : null;
  const b = await ENV_E2E.lancer(chromium);
  try {
    const ctx = await b.newContext(); const p = await ctx.newPage();
    await p.goto(BASE + '/security/index.jsp?content=panelInfos.jsp&lng=fr', { waitUntil: 'domcontentloaded' });
    await p.fill('#str_login', ENV_E2E.LOGIN); await p.fill('#str_password', 'e2etest'); await p.click('#login');
    await p.waitForURL('**/general/**', { timeout: 60000 });
    const telecharger = async (u, f) => {
      const t0 = Date.now();
      const r = await ctx.request.get(BASE + '/general/' + u, { timeout: 120000, failOnStatusCode: false }).catch((e) => ({ erreur: e.message }));
      if (r.erreur) { return { s: 0, texte: r.erreur }; }
      const c = await r.body();
      if (c.slice(0, 4).toString() !== '%PDF') { return { s: r.status(), texte: c.toString('utf8').replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').slice(0, 160), ms: Date.now() - t0 }; }
      fs.writeFileSync(f, c);
      return { s: r.status(), pdf: f, ms: Date.now() - t0 };
    };
    const comparer = async (e) => {
      const fa = path.join(TMP, e.nom + '-ancien.pdf'), fn = path.join(TMP, e.nom + '-nouveau.pdf');
      const a = await telecharger(e.ancien, fa);
      const n = await telecharger(e.nouveau, fn);
      ok(e.nom + ' : nouveau PDF rendu en moins de 15 s', n.pdf && n.ms < 15000, n.s + ' ' + n.ms + ' ms ' + (n.texte || ''));
      if (!n.pdf) { return; }
      if (!a.pdf) { ok(e.nom + ' : ancien PDF rendu, comparaison possible', !!ANCIENS_EN_PANNE.test(e.nom), a.s + ' ' + (a.texte || '') + (ANCIENS_EN_PANNE.test(e.nom) ? ' (panne connue de l\'ancien)' : '')); return; }
      const A = lire(fa, e.nom), B = lire(fn, e.nom);
      const ka = A.lignes.map((x) => x.cle), kb = B.lignes.map((x) => x.cle);
      const tri = (x) => x.slice().sort().join(',');
      const compte = (x) => x.reduce((m, k) => m.set(k, (m.get(k) || 0) + 1), new Map());
      const mA = compte(ka), mB = compte(kb);
      const perdus = [...mA].filter(([k, v]) => (mB.get(k) || 0) < v).length, ajoutes = [...mB].filter(([k, v]) => (mA.get(k) || 0) < v).length;
      ok(e.nom + ' : mêmes lignes', tri(ka) === tri(kb), ka.length + ' anciennes, ' + kb.length + ' nouvelles, perdues ' + perdus + ', ajoutées ' + ajoutes);
      if (tri(ka) === tri(kb) && ka.length > 1) { let i = ka.findIndex((k, j) => k !== kb[j]); ok(e.nom + ' : même ordre', i < 0, i < 0 ? '' : 'première différence à la ligne ' + (i + 1) + ' : ' + ka[i] + ' / ' + kb[i]); }
      /* meme cle : lignes prises dans leur ordre d'apparition */
      const par = new Map(); B.lignes.forEach((x) => { (par.get(x.cle) || par.set(x.cle, []).get(x.cle)).push(x); });
      let manque = 0; const ex = [];
      A.lignes.forEach((x) => {
        const l = par.get(x.cle); if (!l) { return; }
        /* parmi les lignes de meme cle, la meilleure correspondance */
        const reste = l.map((y) => { const m = y.n.slice(), s = y.l.replace(/\s+/g, ''); return x.n.filter((v) => { const i = m.indexOf(v); if (i >= 0) { m.splice(i, 1); return false; } return !(v.length >= 4 && s.includes(v)); }); })
          .sort((u, v) => u.length - v.length)[0];
        if (reste.length) { manque++; if (ex.length < 4) { ex.push(x.cle + ' : ' + reste.join(' ')); } }
      });
      ok(e.nom + ' : tous les nombres des lignes sont repris', manque === 0, manque + ' ligne(s) ; ' + ex.join(' | '));
      const dispo = new Set(net(B.brut).split(/[\r\n\f]+/).flatMap((l) => nombres(l).concat(jetons(l).flatMap(nombres)))),
        absents = [...new Set(A.hors.flatMap((l) => jetons(l).flatMap(nombres)))].filter((v) => v.replace('-', '').length >= 3 && !dispo.has(v));
      ok(e.nom + ' : tous les totaux et en-têtes chiffrés sont repris', absents.length === 0, absents.slice(0, 15).join(' '));
    };
    const liste = ETATS.filter((e) => !choisis || choisis.some((c) => e.nom.startsWith(c)));
    for (const e of liste) { try { await comparer(e); } catch (x) { ok(e.nom + ' : comparaison menée', false, x.message.split('\n')[0]); } }
    /* pieces inexistantes et session absente : page lisible, jamais d'erreur 500 */
    for (const u of ['suggestion/INCONNU', 'retour-fournisseur/INCONNU', 'facture-vente/INCONNU', 'proforma/INCONNU', 'proforma-facture/INCONNU', 'suggestion-reserve/INCONNU', 'inventaire?lg_INVENTAIRE_ID=INCONNU', 'inventaire-filtre?lg_INVENTAIRE_ID=INCONNU']) {
      const r = await telecharger(N + u, path.join(TMP, 'x.pdf'));
      ok(u + ' : pièce introuvable annoncée', r.s === 404 && /introuvable/.test(r.texte || ''), r.s + ' ' + (r.texte || 'pdf'));
    }
    const anonyme = await b.newContext(); const r = await anonyme.request.get(BASE + '/api/v1/editions/clients', { failOnStatusCode: false });
    ok('Sans session : refus, aucune donnée', r.status() === 401 && /session/i.test(await r.text()), r.status());
  } catch (x) { ok('Parcours sans exception', false, x.message.split('\n').slice(0, 3).join(' | ')); } finally {
    await b.close();
    if (process.env.GARDER) { console.log('PDF gardés : ' + TMP); } else { fs.rmSync(TMP, { recursive: true, force: true }); }
    const ko = res.filter((x) => !x).length;
    console.log('\n' + (res.length - ko) + '/' + res.length + (ko ? ' ECHEC' : ' OK'));
    process.exit(ko ? 1 : 0);
  }
})();
