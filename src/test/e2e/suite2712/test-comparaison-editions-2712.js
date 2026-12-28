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
const { fichierEdition } = require('../support/editions');
const BASE = process.env.BASE || 'http://localhost:8080/prestige';
const res = [];
const ok = (n, c, d) => { res.push(!!c); console.log((c ? 'PASS' : 'FAIL') + '  ' + n + (d ? '  [' + String(d).slice(0, 700) + ']' : '')); };
const q = (s) => execFileSync('mariadb', [...ENV_E2E.MARIADB, '--default-character-set=utf8mb4', ENV_E2E.BASE, '-sN', '-e', s], { encoding: 'utf8', maxBuffer: 1 << 28 }).trim();
const un = (s) => q(s + ' LIMIT 1').split(/\r?\n/)[0].split(/\\t|\t/);
/* ancien etat sans modele dans REPORTS : rien a comparer */
const ANCIENS_EN_PANNE = /^inventaire-reserve-(comptage-agent|alerte)/; // il renvoyait le PDF precedent ou une erreur
/* facture de vente : l'ancien HT etait coupe sur la ligne et arrondi au total ; HT + TVA = TTC dans le nouveau, 1 F d'ecart admis */
const UN_FRANC = /^facture-/;
const TMP = fs.mkdtempSync(path.join(os.tmpdir(), 'e2e-editions-'));
const E = encodeURIComponent;

const jour = (j) => new Date(j).toISOString().slice(0, 10);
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
const tva = q('SELECT lg_CODE_TVA_ID FROM t_famille GROUP BY 1 ORDER BY COUNT(*) DESC LIMIT 1, 1');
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

/* mots places a leur position exacte : une ligne visuelle = mots a la meme hauteur ; ecart large = autre colonne */
const decode = (t) => t.replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&#39;|&apos;/g, "'").replace(/&amp;/g, '&');
/* poppler seul connait les positions (-bbox) ; l'outil du meme nom livre avec Git ne les donne pas */
const POPPLER = (() => {
  const g = path.join(process.env.LOCALAPPDATA || '', 'Microsoft/WinGet/Packages');
  const c = ['pdftotext'].concat((fs.existsSync(g) ? fs.readdirSync(g) : []).filter((d) => /Poppler/i.test(d))
    .flatMap((d) => fs.readdirSync(path.join(g, d)).filter((x) => /^poppler/.test(x)).map((x) => path.join(g, d, x, 'Library/bin/pdftotext.exe'))));
  return c.find((x) => { const r = require('child_process').spawnSync(x, ['-h'], { encoding: 'utf8' }); return /-bbox/.test((r.stdout || '') + (r.stderr || '')); });
})();
function visuelles(fichier) {
  const x = execFileSync(POPPLER, ['-enc', 'UTF-8', '-bbox', fichier, '-'], { encoding: 'utf8', maxBuffer: 1 << 29, stdio: ['ignore', 'pipe', 'ignore'] });
  const r = [];
  x.split('<page ').slice(1).forEach((page, np) => {
    const mots = [...page.matchAll(/<word xMin="([\d.-]+)" yMin="([\d.-]+)" xMax="([\d.-]+)" yMax="([\d.-]+)">([^<]*)<\/word>/g)]
      .map((m) => ({ x: +m[1], X: +m[3], y: (+m[2] + +m[4]) / 2, h: +m[4] - +m[2], t: net(decode(m[5])).trim() })).filter((m) => m.t).sort((a, b) => a.y - b.y);
    let l = null; const lignes = [];
    mots.forEach((m) => { if (!l || m.y - l.y > 2.6) { l = { p: np, y: m.y, mots: [] }; lignes.push(l); } l.mots.push(m); });
    lignes.forEach((v) => {
      v.mots.sort((a, b) => a.x - b.x); v.cols = [];
      v.mots.forEach((m, i) => { const a = v.mots[i - 1]; if (a && m.x - a.X < 0.45 * m.h) { v.cols[v.cols.length - 1] += ' ' + m.t; } else { v.cols.push(m.t); } });
      v.l = v.cols.join('   '); r.push(v);
    });
  });
  return r;
}
const NOMBRE = /^[-+]?\d[\d .,:\/%-]*( ?(F|FCFA|F CFA|%))?$/;
const sansAccent = (t) => t.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toUpperCase();
/* l'ancien etat coupait les codes de plus de 7 ou 10 chiffres : compares sur leurs 8 premiers */
const DEBUTS = new Set([...CIPS].filter((x) => /^\d{9,}D?$/.test(x)).map((x) => x.slice(0, 8)));
const code = (mots, cles) => mots.map((m) => (cles === CIPS && /^\d{8,}D?$/.test(m) && DEBUTS.has(m.slice(0, 8)) ? m.slice(0, 8) : cles.has(m) ? m : null)).find(Boolean) || null;
function lire(fichier, nom) {
  const vues = visuelles(fichier), lignes = [], hors = [];
  const cles = nom.startsWith('clients') ? CODES.clients : /tiers|bordereaux/.test(nom) ? CODES.tiers : CIPS;
  vues.forEach((v) => {
    v.cle = nom.startsWith('caisse') ? (/^\d{2}\/\d{2}\b|\b\d{2}:\d{2}\b/.test(v.l) && v.mots.map((m) => m.t).find((m) => /^\d{6,}|^[A-Z]*\d{4,}/.test(m))) || null
      : /^bordereaux/.test(nom) ? (/^\d+$/.test(v.cols[v.cols.length - 2] || '') && NOMBRE.test(v.cols[v.cols.length - 1]) && !/total|^null/i.test(v.l) ? v.cols.slice(-2).join('/') : null)
      : /^tiers/.test(nom) ? (/^\d{4}$/.test(v.cols[v.cols.length - 2] || '') && /^\d[\d ]*$/.test(v.cols[v.cols.length - 1]) ? v.cols.slice(-2).join('/').replace(/ /g, '') : null)
      : code(v.mots.slice(0, 4).map((m) => m.t), cles);
    /* facture : l'ancien coupait le « D » des articles au detail */
    if (v.cle && /^facture-/.test(nom)) { v.cle = v.cle.replace(/D$/, ''); }
    if (v.cle) { lignes.push({ cle: v.cle, l: v.l, v, autour: [] }); } else if (!BRUIT.test(v.l)) { hors.push(v.l); }
  });
  /* suite d'une cellule sur plusieurs lignes : rattachee a la ligne la plus proche */
  let k = 0, vente = '';
  if (/^avoirs/.test(nom)) { vues.forEach((v) => { vente = (v.l.match(/\d{6}_\d+/) || [vente])[0]; v.vente = vente; }); }
  vues.filter((v) => !v.cle).forEach((v) => {
    let m = null; while (k < lignes.length - 1 && (lignes[k].v.p < v.p || (lignes[k].v.p === v.p && lignes[k].v.y < v.y - 40))) { k++; }
    for (let i = Math.max(0, k - 2); i < lignes.length && i < k + 8; i++) { const d = lignes[i].v.p === v.p ? Math.abs(lignes[i].v.y - v.y) : 1e9; if (d < 22 && (!m || d < m.d)) { m = { d, i }; } }
    if (m) { lignes[m.i].autour.push(v.l); }
  });
  lignes.forEach((x) => {
    const c = x.v.cols.map((t) => t.replace(new RegExp('(^|\\s)' + x.cle.replace(/[^\w]/g, '\\$&') + (/^\d{8}$/.test(x.cle) ? '\\d*D?' : '') + '(\\s|$)'), ' ').trim()).filter(Boolean);
    x.n = c.filter((t) => NOMBRE.test(t)).flatMap(nombres);
    x.mots = c.filter((t) => !NOMBRE.test(t)).flatMap((t) => sansAccent(t).match(/[A-Z]{4,}/g) || []);
    x.tout = nombres(x.l.replace(x.cle, '   ')).concat(x.v.cols.flatMap(nombres), x.autour.flatMap(nombres));
    x.texte = sansAccent(x.l + ' ' + x.autour.join(' ')).replace(/\s+/g, '');
  });
  return { vues, lignes, hors, titres: sansAccent(hors.join(' ')).replace(/\s+/g, '') };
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
      let c = await r.body();
      /* poste local : tous les domaines ecrivent leurs PDF dans le dossier de domain1, une adresse exacte repond alors 404 */
      if (r.status() === 404 && /\/prestige\/data\/reports\/pdf\/[^/]+\.pdf$/.test(r.url()) && fs.existsSync(fichierEdition(r.url()))) { c = fs.readFileSync(fichierEdition(r.url())); }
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
      if (!a.pdf || ANCIENS_EN_PANNE.test(e.nom)) { ok(e.nom + ' : ancien PDF rendu, comparaison possible', !!ANCIENS_EN_PANNE.test(e.nom), a.s + ' ' + (a.texte || '') + (ANCIENS_EN_PANNE.test(e.nom) ? ' (panne connue de l\'ancien)' : '')); return; }
      const A = lire(fa, e.nom), B = lire(fn, e.nom);
      const ka = A.lignes.map((x) => x.cle), kb = B.lignes.map((x) => x.cle);
      const tri = (x) => x.slice().sort().join(',');
      const compte = (x) => x.reduce((m, k) => m.set(k, (m.get(k) || 0) + 1), new Map());
      const mA = compte(ka), mB = compte(kb);
      const perdus = [...mA].filter(([k, v]) => (mB.get(k) || 0) < v).length, ajoutes = [...mB].filter(([k, v]) => (mA.get(k) || 0) < v).length;
      ok(e.nom + ' : mêmes lignes', tri(ka) === tri(kb), ka.length + ' anciennes, ' + kb.length + ' nouvelles, perdues ' + perdus + ', ajoutées ' + ajoutes);
      /* avoirs : l'ordre des produits d'une vente n'etait pas fixe, on compare celui des ventes ; clients : homonymes dans un ordre quelconque */
      const meme = (i) => (/^avoirs/.test(e.nom) ? A.lignes[i].v.vente === B.lignes[i].v.vente : ka[i] === kb[i] || (/^(clients|tiers)/.test(e.nom) && (sansAccent(A.lignes[i].l).match(/\b[A-Z]+\b/g) || []).some((w) => B.lignes[i].texte.includes(w))));
      if (tri(ka) === tri(kb) && ka.length > 1) { const i = ka.findIndex((k, j) => !meme(j)); ok(e.nom + ' : même ordre', i < 0, i < 0 ? '' : 'première différence à la ligne ' + (i + 1) + ' : ' + ka[i] + ' / ' + kb[i]); }
      /* meme cle : lignes prises dans leur ordre d'apparition */
      const par = new Map(); B.lignes.forEach((x) => { (par.get(x.cle) || par.set(x.cle, []).get(x.cle)).push(x); });
      let manque = 0; const ex = [];
      A.lignes.forEach((x) => {
        const l = par.get(x.cle); if (!l) { return; }
        /* parmi les lignes de meme cle, la meilleure correspondance */
        const reste = l.map((y) => { const m = y.tout.slice(); return x.n.filter((v) => { let i = m.indexOf(v); if (i < 0 && UN_FRANC.test(e.nom)) { i = m.findIndex((w) => Math.abs(w - v) === 1 && v.length > 2); }
          /* comptage : sous « FOURN », l'ancien affichait le code du rayon (deja dans le titre) ; le nouveau, celui du grossiste */
          if (i < 0 && /^inventaire-(emplacement|unitaire)-comptage$/.test(e.nom) && v === x.n[x.n.length - 1] && B.vues.some((w) => new RegExp('^' + v + '\\b').test(w.l))) { return false; }
          /* clients : matricule coupe par l'ancien */
          if (i < 0 && /^clients/.test(e.nom) && v.length > 4) { i = m.findIndex((w) => w.startsWith(v)); } if (i >= 0) { m.splice(i, 1); return false; } return true; }); })
          .sort((u, v) => u.length - v.length)[0];
        if (reste.length) { manque++; if (ex.length < 4) { ex.push(x.cle + ' : ' + reste.join(' ')); } }
      });
      let sansTexte = 0; const ext = [];
      A.lignes.forEach((x) => { const l = par.get(x.cle); if (!l) { return; }
        const reste = l.map((y) => x.mots.filter((w) => !y.texte.includes(w) && !B.titres.includes(w))).sort((u, v) => u.length - v.length)[0];
        if (reste.length) { sansTexte++; if (ext.length < 4) { ext.push(x.cle + ' : ' + (/clients|avoirs|caisse/.test(e.nom) ? reste.length + ' mot(s)' : reste.join(' '))); } } });
      ok(e.nom + ' : tous les textes des lignes sont repris', sansTexte === 0, sansTexte + ' ligne(s) ; ' + ext.join(' | '));
      ok(e.nom + ' : tous les nombres des lignes sont repris', manque === 0, manque + ' ligne(s) ; ' + ex.join(' | '));
      const dispo = new Set(B.vues.flatMap((v) => nombres(v.l).concat(v.cols.flatMap(nombres), nombres(v.cols.join(' ')))));
      /* suggestion : l'ancien repetait en bas de page un cumul provisoire ; seul le total final est compare */
      const absents = [...new Set((e.nom === 'suggestion' ? A.hors.slice(-14) : A.hors).flatMap((l) => jetons(l).filter((t) => NOMBRE.test(t) || /:/.test(t)).flatMap(nombres)))]
        .filter((v) => v.replace('-', '').length >= 3 && !dispo.has(v) && !(e.nom === 'suggestion' && [...dispo].some((w) => w.length === v.length + 1 && w.startsWith(v)) ) && !(UN_FRANC.test(e.nom) && [1, -1].some((d) => dispo.has(String(+v + d)))));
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
    ok('Sans session : refus, aucune donnée', r.status() === 401 && /session|connecter/i.test(await r.text()), r.status());
  } catch (x) { ok('Parcours sans exception', false, x.message.split('\n').slice(0, 3).join(' | ')); } finally {
    await b.close();
    if (process.env.GARDER) { console.log('PDF gardés : ' + TMP); } else { fs.rmSync(TMP, { recursive: true, force: true }); }
    const ko = res.filter((x) => !x).length;
    console.log('\n' + (res.length - ko) + '/' + res.length + (ko ? ' ECHEC' : ' OK'));
    process.exit(ko ? 1 : 0);
  }
})();
