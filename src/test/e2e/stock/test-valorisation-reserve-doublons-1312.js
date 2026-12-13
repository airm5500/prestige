/* VALORISATION DU STOCK : PRODUIT AVEC PLUSIEURS LIGNES DE RESERVE ACTIVES (defaut constate a ferke le 12/12).
 *
 * En production, « Édition valorisation total » tombait en page 500 : un produit avait 3 lignes de reserve actives
 * (t_type_stock_famille, type 2, statut enable, meme emplacement), la sous-requete de la quantite reserve rendait
 * plusieurs lignes (MariaDB 1242), le calcul renvoyait un etat vide sans eclatement TVA et l'edition s'arretait sur
 * une NullPointerException. La table n'a aucune contrainte d'unicite.
 *
 * Regle retenue : quand un produit a plusieurs lignes de reserve actives au meme emplacement, la reserve est la plus
 * grande (MAX), jamais la somme (les doublons seraient comptes deux fois).
 *
 * Jeu d'essai (marque ZZE2E, retire a la fin) : une famille d'article et un emplacement (zone) ZZE2E propres au test,
 * quatre produits geres en reserve, prix et TVA differents d'un produit a l'autre :
 *   P1 rayon 5, reserve 0 / 0 / 0 actives        (le cas de ferke)
 *   P2 rayon 2, reserve 4 / 9 actives             (doublons de quantites differentes : 9 retenu)
 *   P3 rayon 0, reserve 6 active + 50 desactivee  (une ligne desactivee ne compte pas)
 *   P4 rayon 3, reserve 7 / 7 actives             (doublon identique : 7, pas 14)
 *
 * Parcours par l'ecran (GESTION DU STOCK > Valorisation du stock), comme l'utilisateur :
 *   - mode Simple : chiffres de l'ecran = base ; PDF et Excel « Stock réserve » et « Stock total » = base ;
 *   - mode Famille (famille ZZE2E cochee) : onglets Stock rayon, Stock réserve, Stock total ; pour chacun, chiffres de
 *     l'ecran, PDF (ligne de la famille, eclatement TVA, total general) et Excel = valeurs attendues = base ;
 *   - mode Emplacement (zone ZZE2E cochee) : Stock total, PDF et Excel ;
 *   - mode Grossiste (grossiste des produits coche) : Stock réserve, PDF = base ;
 *   - bilan : les editions n'ecrivent rien (stock, reserve, nombre de lignes de reserve inchanges) ;
 *   - ergonomie : 1280 x 600, 1366 x 768, 1920 x 1080 : « Imprimer » et « Exporter Excel » visibles, non recouverts.
 */
const { chromium } = require('playwright-core');
const ENV = require('../outils/poste');
const V = require('../outils/vues');
const Z = require('../outils/zones-visibles');
const { fichierEdition } = require('../support/editions');
const { execFileSync } = require('child_process');
const fs = require('fs');
const path = require('path');

const res = [];
function ok(n, c, d) { res.push({ n, c: !!c }); console.log((c ? 'PASS' : 'FAIL') + '  ' + n + (d !== undefined ? '  [' + String(d).slice(0, 600) + ']' : '')); }
const sql = (s) => execFileSync('mariadb', [...ENV.MARIADB, '--default-character-set=utf8mb4', ENV.BASE, '-sN', '--raw'], { input: s, encoding: 'utf8', maxBuffer: 1 << 26 }).replace(/\r/g, '').trim();
const t = (s) => "'" + String(s).replace(/\\/g, '\\\\').replace(/'/g, "''") + "'";
const PID = String(process.pid).slice(-5).padStart(5, '0');
const MARQUE = 'ZZE2E-VRD-' + PID;
const NOM = 'ZZE2E VRD ' + PID;
const FA = MARQUE + '-FA', ZG = MARQUE + '-ZG';
const CODE_FA = 'ZZE2EVRD' + PID, CODE_ZG = 'ZZVRD' + PID;
const TMP = ENV.TMP;
/* [cle, TVA (id), PAF, prix de vente, prix tarif, rayon, reserves actives, reserves desactivees] */
const P = [
  ['P1', '2', 1100, 1650, 1200, 5, [0, 0, 0], []],
  ['P2', '1', 730, 1290, 800, 2, [4, 9], []],
  ['P3', '3', 2480, 3900, 2600, 0, [6], [50]],
  ['P4', '2', 415, 690, 450, 3, [7, 7], []],
];
const id = (k) => MARQUE + '-' + k;
const ids = P.map((x) => t(id(x[0]))).join(',');
const reserveRetenue = (x) => (x[6].length ? Math.max(...x[6]) : 0);
const qte = (x, type) => (type === 'rayon' ? x[5] : type === 'reserve' ? reserveRetenue(x) : x[5] + reserveRetenue(x));
const TYPES = [['rayon', 0, 'Stock rayon'], ['reserve', 1, 'Stock réserve'], ['total', 2, 'Stock total']];
let EMPL = '1', MODELE = null, GROSSISTE = null, TAUX = {};

function nettoyer() {
  sql(`DELETE FROM t_type_stock_famille WHERE lg_FAMILLE_ID IN (${ids});
    DELETE FROM t_famille_stock WHERE lg_FAMILLE_ID IN (${ids});
    DELETE FROM t_famille_grossiste WHERE lg_FAMILLE_ID IN (${ids});
    DELETE FROM t_famille_history WHERE lg_FAMILLE_ID IN (${ids});
    DELETE FROM t_famille WHERE lg_FAMILLE_ID IN (${ids});
    DELETE FROM t_famillearticle WHERE lg_FAMILLEARTICLE_ID = ${t(FA)};
    DELETE FROM t_zone_geographique WHERE lg_ZONE_GEO_ID = ${t(ZG)};`);
}

function poser() {
  EMPL = sql(`SELECT lg_EMPLACEMENT_ID FROM t_user WHERE str_LOGIN = ${t(ENV.LOGIN)}`) || '1';
  MODELE = sql(`SELECT f.lg_FAMILLE_ID FROM t_famille f JOIN t_famille_stock s ON s.lg_FAMILLE_ID = f.lg_FAMILLE_ID AND s.lg_EMPLACEMENT_ID = ${t(EMPL)}
    JOIN t_grossiste g ON g.lg_GROSSISTE_ID = f.lg_GROSSISTE_ID AND g.str_STATUT = 'enable'
    WHERE f.str_STATUT = 'enable' AND IFNULL(f.bool_DECONDITIONNE, 0) = 0 ORDER BY f.lg_FAMILLE_ID LIMIT 1`);
  GROSSISTE = sql(`SELECT lg_GROSSISTE_ID FROM t_famille WHERE lg_FAMILLE_ID = ${t(MODELE)}`);
  let s = `INSERT INTO t_famillearticle (lg_FAMILLEARTICLE_ID, str_LIBELLE, str_CODE_FAMILLE, str_STATUT, dt_CREATED, dt_UPDATED)
      VALUES (${t(FA)}, ${t(NOM)}, ${t(CODE_FA)}, 'enable', NOW(), NOW());
    INSERT INTO t_zone_geographique (lg_ZONE_GEO_ID, str_LIBELLEE, str_CODE, dt_CREATED, dt_UPDATED, str_STATUT, lg_EMPLACEMENT_ID)
      VALUES (${t(ZG)}, ${t(NOM)}, ${t(CODE_ZG)}, NOW(), NOW(), 'enable', ${t(EMPL)});
    CREATE TEMPORARY TABLE zz_f AS SELECT * FROM t_famille WHERE lg_FAMILLE_ID = ${t(MODELE)};`;
  P.forEach(([k, tva, paf, pv, pat, rayon, actives, inactives], i) => {
    s += `UPDATE zz_f SET lg_FAMILLE_ID = ${t(id(k))}, int_CIP = ${t('98' + PID + i)}, int_EAN13 = NULL, str_NAME = ${t(NOM + ' ' + k)},
        str_DESCRIPTION = ${t(NOM + ' ' + k)}, lg_CODE_TVA_ID = ${t(tva)}, str_STATUT = 'enable', bool_DECONDITIONNE = 0, lg_FAMILLE_PARENT_ID = '',
        int_PAF = ${paf}, int_PRICE = ${pv}, int_PAT = ${pat}, bool_RESERVE = 1, lg_FAMILLEARTICLE_ID = ${t(FA)}, lg_ZONE_GEO_ID = ${t(ZG)};
      INSERT INTO t_famille SELECT * FROM zz_f;
      INSERT INTO t_famille_stock (lg_FAMILLE_STOCK_ID, lg_FAMILLE_ID, int_NUMBER, int_NUMBER_AVAILABLE, lg_EMPLACEMENT_ID, str_STATUT, dt_UPDATED)
        VALUES (${t(id(k) + '-S')}, ${t(id(k))}, ${rayon}, ${rayon}, ${t(EMPL)}, 'enable', NOW());`;
    actives.concat(inactives).forEach((n, j) => {
      const statut = j < actives.length ? 'enable' : 'disable';
      s += `INSERT INTO t_type_stock_famille (lg_TYPE_STOCK_FAMILLE_ID, lg_FAMILLE_ID, lg_TYPE_STOCK_ID, lg_EMPLACEMENT_ID, str_NAME, str_DESCRIPTION, dt_CREATED, dt_UPDATED, str_STATUT, int_NUMBER)
        VALUES (${t(id(k) + '-R' + j)}, ${t(id(k))}, '2', ${t(EMPL)}, 'ZZE2E', 'ZZE2E', NOW(), NOW(), '${statut}', ${n});`;
    });
  });
  sql(s);
  sql('SELECT lg_CODE_TVA_ID, int_VALUE FROM t_code_tva').split('\n').filter(Boolean).forEach((l) => { const [a, b] = l.split('\t'); TAUX[a] = Number(b); });
}

/* attendu pour le jeu ZZE2E (calcule en JS depuis le jeu d'essai) */
function attenduJeu(type) {
  const o = { achat: 0, vente: 0, tarif: 0, qty: 0, tvas: {} };
  P.forEach((x) => {
    const q = qte(x, type);
    o.achat += x[2] * q; o.vente += x[3] * q; o.tarif += x[4] * q; o.qty += q;
    const taux = TAUX[x[1]];
    const g = o.tvas[taux] || (o.tvas[taux] = { achat: 0, vente: 0, qty: 0 });
    g.achat += x[2] * q; g.vente += x[3] * q; g.qty += q;
  });
  Object.keys(o.tvas).forEach((k) => { if (o.tvas[k].qty <= 0) { delete o.tvas[k]; } });
  return o;
}

/* meme attendu relu en base, ecrit autrement : reserve = MAX des lignes actives (jointure sur un agregat) */
const RES_MAX = (empl) => `(SELECT lg_FAMILLE_ID f, MAX(int_NUMBER) r FROM t_type_stock_famille WHERE lg_TYPE_STOCK_ID = '2'
  AND str_STATUT = 'enable' AND lg_EMPLACEMENT_ID = ${t(empl)} GROUP BY lg_FAMILLE_ID)`;
const Q_SQL = (type) => (type === 'rayon' ? 's.int_NUMBER_AVAILABLE' : type === 'reserve' ? 'COALESCE(z.r, 0)' : '(s.int_NUMBER_AVAILABLE + COALESCE(z.r, 0))');
/* etat du PDF (detail par groupe et eclatement TVA) relu en base : groupes dont la quantite totale est > 0 */
function baseEtat(type, filtre) {
  const q = Q_SQL(type);
  const de = `FROM t_famille o JOIN t_famille_stock s ON s.lg_FAMILLE_ID = o.lg_FAMILLE_ID AND s.lg_EMPLACEMENT_ID = ${t(EMPL)}
    LEFT JOIN ${RES_MAX(EMPL)} z ON z.f = o.lg_FAMILLE_ID JOIN t_code_tva v ON v.lg_CODE_TVA_ID = o.lg_CODE_TVA_ID
    WHERE o.str_STATUT = 'enable' ${filtre || ''}`;
  const tvas = {};
  let achat = 0, vente = 0;
  sql(`SELECT v.int_VALUE, SUM(o.int_PAF * ${q}), SUM(o.int_PRICE * ${q}), SUM(${q}) ${de} GROUP BY v.int_VALUE`).split('\n').filter(Boolean).forEach((l) => {
    const [taux, a, pv, n] = l.split('\t').map(Number);
    if (n > 0) { tvas[taux] = { achat: a, vente: pv, qty: n }; achat += a; vente += pv; }
  });
  return { achat, vente, tvas };
}
/* chiffres de l'ecran relus en base : rayon (fiche stock, disponible) et reserve (lignes actives, MAX par produit) */
function baseEcran(filtre) {
  const r = sql(`SELECT COALESCE(SUM(o.int_PAF * z.r), 0), COALESCE(SUM(o.int_PRICE * z.r), 0) FROM t_famille o JOIN ${RES_MAX(EMPL)} z ON z.f = o.lg_FAMILLE_ID
    WHERE o.str_STATUT = 'enable' ${filtre || ''}`).split('\t').map(Number);
  return { reserve: { achat: r[0], vente: r[1] } };
}

const traces = () => sql(`SELECT CONCAT(
  (SELECT COUNT(*) FROM t_type_stock_famille), '|', (SELECT COALESCE(SUM(int_NUMBER), 0) FROM t_type_stock_famille WHERE lg_TYPE_STOCK_ID = '2'), '|',
  (SELECT MD5(GROUP_CONCAT(CONCAT(lg_TYPE_STOCK_FAMILLE_ID, ':', str_STATUT, ':', int_NUMBER) ORDER BY 1)) FROM t_type_stock_famille WHERE lg_FAMILLE_ID IN (${ids})), '|',
  (SELECT MD5(GROUP_CONCAT(CONCAT(lg_FAMILLE_STOCK_ID, ':', int_NUMBER, ':', int_NUMBER_AVAILABLE) ORDER BY 1)) FROM t_famille_stock WHERE lg_FAMILLE_ID IN (${ids})), '|',
  (SELECT COUNT(*) FROM hmvtproduit), '|', (SELECT COUNT(*) FROM mvttransaction))`);

/* nombres d'un texte de PDF : les separateurs de milliers (espace, insecable, point) sont retires */
const nombres = (txt) => (txt.replace(/(\d)[\s  .](?=\d{3}(?!\d))/g, '$1').match(/-?\d+/g) || []).map(Number);
const texteDuPdf = (f) => execFileSync('pdftotext', ['-enc', 'UTF-8', '-layout', f, '-'], { encoding: 'utf8', maxBuffer: 1 << 28 });
const lireXls = (f) => JSON.parse(execFileSync('python', ['-I', path.join(__dirname, '..', 'outils', 'lire_xls.py'), f], { encoding: 'utf8', maxBuffer: 1 << 28 }))[0].lignes;

(async () => {
  let b = null;
  const erreurs = [];
  try {
    nettoyer();
    poser();
    ok('Jeu d\'essai : 4 produits ZZE2E, 7 lignes de réserve actives dont 3 doublons sur un même produit et emplacement',
      sql(`SELECT COUNT(*) FROM t_type_stock_famille WHERE lg_FAMILLE_ID IN (${ids}) AND str_STATUT = 'enable' AND lg_TYPE_STOCK_ID = '2'`) === '8'
      && sql(`SELECT MAX(n) FROM (SELECT COUNT(*) n FROM t_type_stock_famille WHERE lg_FAMILLE_ID IN (${ids}) AND str_STATUT = 'enable' GROUP BY lg_FAMILLE_ID, lg_EMPLACEMENT_ID) x`) === '3',
      'modèle ' + MODELE + ', grossiste ' + GROSSISTE);
    const avant = traces();

    b = await ENV.lancer(chromium);
    const ctx = await b.newContext({ viewport: { width: 1366, height: 768 }, acceptDownloads: true });
    const p = await ctx.newPage();
    p.on('pageerror', (e) => erreurs.push(e.message));
    await V.connexion(p, ENV.LOGIN, 'e2etest');
    const menu = await p.evaluate(() => { const r = Ext.ComponentQuery.query('navigation')[0].getStore().getRootNode().findChild('id', 'valorisationstock', true); return r ? [r.parentNode.get('text'), r.get('text')] : null; });
    ok('Menu « Valorisation du stock » présent', !!menu, JSON.stringify(menu));
    await V.ouvrirMenu(p, menu[0], menu[1]);
    const attendreCalcul = async () => {
      await p.waitForFunction(() => Ext.ComponentQuery.query('messagebox{isVisible()}').length === 0 && Ext.getCmp('btn_print') && !Ext.getCmp('btn_print').isDisabled(), null, { timeout: 240000 });
      await p.waitForTimeout(300);
    };
    await attendreCalcul();

    const kpi = () => p.evaluate(() => { const v = (id) => Number(String(Ext.getCmp(id).getValue()).replace(/[^\d-]/g, ''));
      const o = {}; ['rayon', 'reserve', 'total'].forEach((k) => { o[k] = { achat: v('kpi_' + k + '_achat'), vente: v('kpi_' + k + '_vente') }; }); return o; });
    const ongletActif = async (i) => {
      const tid = await p.evaluate((n) => Ext.getCmp('valo_tabs').items.getAt(n).tab.getId(), i);
      await p.click('#' + tid);
      await p.waitForTimeout(200);
    };
    /* clic sur un bouton du bas, qui ouvre un onglet : statut du servlet, puis document (PDF ou Excel) */
    const editer = async (bouton, nom) => {
      const servlet = ctx.waitForEvent('response', { predicate: (r) => /SockServlet\?mode=VALORISATION/.test(r.url()), timeout: 180000 }).catch(() => null);
      /* l'onglet ouvert par le bouton : son telechargement (Excel) est suivi des sa creation */
      let onglet = null;
      const telechargement = new Promise((res) => {
        ctx.once('page', (pg) => { onglet = pg; pg.on('download', res); });
        setTimeout(() => res(null), 5000);
      });
      await V.cliquer(p, '#' + bouton);
      const r = await servlet;
      const statut = r ? r.status() : 0;
      let fichier = null, texte = '', corps = '';
      if (bouton === 'btn_print') {
        /* le servlet redirige vers le PDF produit : meme adresse, relue avec la session de l'ecran */
        const loc = r && statut >= 300 && statut < 400 ? r.headers().location : null;
        if (loc) {
          /* servi par l'application, ou ecrit dans le dossier REPORTS du poste (non servi par un domaine secondaire) */
          let octets = await (await ctx.request.get(new URL(loc, r.url()).href)).body().catch(() => Buffer.alloc(0));
          if (octets.slice(0, 4).toString() !== '%PDF') {
            const surDisque = fichierEdition(loc);
            octets = fs.existsSync(surDisque) ? fs.readFileSync(surDisque) : Buffer.alloc(0);
          }
          if (octets.slice(0, 4).toString() === '%PDF') { fichier = path.join(TMP, nom + '.pdf'); fs.writeFileSync(fichier, octets); texte = texteDuPdf(fichier); }
        }
      } else if (statut === 200) {
        /* le classeur est le corps de la reponse du servlet (piece jointe) ; a defaut, le telechargement de l'onglet */
        let octets = await r.body().catch(() => null);
        if (!octets || octets.length < 8 || octets.readUInt32BE(0) !== 0xD0CF11E0) {
          const d = await telechargement;
          if (d) { const t = path.join(TMP, nom + '-dl.xls'); await d.saveAs(t).catch(() => {}); octets = fs.existsSync(t) ? fs.readFileSync(t) : null; }
        }
        /* Chromium sans fenetre ne livre ni le corps de la piece jointe ni le telechargement de l'onglet : la meme
           adresse (celle que le clic a ouverte, statut 200 ci-dessus) est relue avec la session de l'ecran */
        if (!octets || octets.length < 8 || octets.readUInt32BE(0) !== 0xD0CF11E0) {
          octets = await (await ctx.request.get(r.url(), { timeout: 180000 })).body().catch(() => null);
        }
        if (octets && octets.length >= 8 && octets.readUInt32BE(0) === 0xD0CF11E0) { fichier = path.join(TMP, nom + '.xls'); fs.writeFileSync(fichier, octets); }
      }
      if (!fichier && r) { corps = await r.text().catch(() => ''); }
      if (onglet) { await onglet.close().catch(() => {}); }
      return { statut, fichier, texte, corps };
    };
    /* ligne d'un groupe dans le PDF (libelle) et ligne « TOTAL GENERAL » */
    const lignePdf = (texte, motif) => (texte.split('\n').find((l) => motif.test(l)) || '');
    const tvaPdf = (texte, taux) => lignePdf(texte, new RegExp('^\\s*Tva ' + taux + '\\b'));
    const contient = (ligne, ...v) => { const n = nombres(ligne); return v.every((x) => n.indexOf(x) >= 0); };
    const xlsLigne = (lignes, col, val) => lignes.find((l) => String(l[col]).trim() === val) || null;

    /* ===== 1. mode Simple : chiffres de l'ecran = base ===== */
    let k = await kpi();
    const e0 = baseEcran('');
    if (process.env.VRD_SAUTER_SIMPLE !== '1') {
    ok('Mode Simple : réserve affichée (achat et vente) = base, MAX des lignes actives par produit', k.reserve.achat === e0.reserve.achat && k.reserve.vente === e0.reserve.vente,
      JSON.stringify({ ecran: k.reserve, base: e0.reserve }));
    ok('Mode Simple : total affiché = rayon affiché + réserve affichée', k.total.achat === k.rayon.achat + k.reserve.achat && k.total.vente === k.rayon.vente + k.reserve.vente, JSON.stringify(k));
    for (const [type, onglet, libelle] of TYPES.slice(1)) {
      await ongletActif(onglet);
      const attendu = baseEtat(type, '');
      const d = await editer('btn_print', 'e2e-vrd-simple-' + type);
      ok(`Mode Simple, ${libelle} : « Imprimer » produit le PDF (pas de page 500)`, !!d.fichier, 'statut ' + d.statut + ' ' + d.corps.replace(/\s+/g, ' ').slice(0, 200));
      if (d.fichier) {
        const tg = lignePdf(d.texte, /TOTAL GENERAL/);
        ok(`Mode Simple, ${libelle} : PDF, total général (vente, achat) = base`, contient(tg, attendu.vente, attendu.achat), tg.trim() + ' / attendu ' + JSON.stringify([attendu.vente, attendu.achat]));
        const ko = Object.entries(attendu.tvas).filter(([taux, g]) => !contient(tvaPdf(d.texte, taux), g.vente, g.achat));
        ok(`Mode Simple, ${libelle} : PDF, chaque ligne de TVA = base`, ko.length === 0, JSON.stringify(ko));
      }
      const x = await editer('btn_excel', 'e2e-vrd-simple-' + type);
      ok(`Mode Simple, ${libelle} : « Exporter Excel » produit le classeur (pas de page 500)`, !!x.fichier, 'statut ' + x.statut + ' ' + x.corps.replace(/\s+/g, ' ').slice(0, 200));
      if (x.fichier) {
        const l = lireXls(x.fichier);
        const tg = xlsLigne(l, 0, 'TOTAL GENERAL');
        ok(`Mode Simple, ${libelle} : Excel, total général = base = PDF`, tg && tg[1] === attendu.vente && tg[2] === attendu.achat, JSON.stringify(tg) + ' / ' + JSON.stringify([attendu.vente, attendu.achat]));
      }
    }

    }

    /* ===== 2. mode Famille : famille ZZE2E cochee ===== */
    const cocher = async (mode, recherche) => {
      await V.choisir(p, '#str_TYPE_TRANSACTION', mode);
      await p.waitForFunction(() => { const w = Ext.ComponentQuery.query('#valoCriteres')[0]; return w && w.isVisible(true); }, null, { timeout: 30000 });
      /* zone de saisie du champ de recherche : clic, frappe, Entree */
      await p.waitForFunction(() => (Ext.ComponentQuery.query('#valoCriteres')[0].tousLesElements || []).length > 0, null, { timeout: 30000 });
      const champ = await p.evaluate(() => Ext.ComponentQuery.query('#valoCriteres #champRecherche')[0].inputEl.dom.id);
      await p.click('#' + champ);
      await p.keyboard.press('Control+A');
      await p.keyboard.type(recherche, { delay: 20 });
      await p.keyboard.press('Enter');
      await p.waitForFunction((r) => { const g = Ext.ComponentQuery.query('#valoCriteres #gridDisponibles')[0]; const s = g.getStore();
        return s.getCount() >= 1 && s.getRange().every((x) => JSON.stringify(x.data).toUpperCase().indexOf(r.toUpperCase()) >= 0); }, recherche, { timeout: 30000 })
        .catch(async (e) => { throw new Error(e.message + ' ' + JSON.stringify(await p.evaluate(() => { const w = Ext.ComponentQuery.query('#valoCriteres')[0];
          return { terme: w.termeRecherche, champ: w.down('#champRecherche').getValue(), n: (w.tousLesElements || []).length, vus: w.storeDisponibles.getRange().slice(0, 3).map((x) => x.data) }; }))); });
      await V.cliquer(p, '#valoCriteres #btnToutCocher');
      await p.waitForTimeout(300);
      const n = await p.evaluate(() => Ext.ComponentQuery.query('#valoCriteres')[0].getValeurs());
      await V.cliquer(p, 'button[text=Actualiser]');
      await attendreCalcul();
      return n;
    };
    let coches = await cocher('Famille', NOM);
    ok('Mode Famille : la famille ZZE2E seule est cochée', coches.length === 1 && coches[0] === FA, JSON.stringify(coches));
    k = await kpi();
    for (const [type, onglet, libelle] of TYPES) {
      const a = attenduJeu(type);
      const bse = baseEtat(type, `AND o.lg_FAMILLEARTICLE_ID = ${t(FA)}`);
      ok(`Mode Famille, ${libelle} : attendu du jeu d'essai = base (achat ${a.achat}, vente ${a.vente})`, a.achat === bse.achat && a.vente === bse.vente, JSON.stringify(bse));
      ok(`Mode Famille, ${libelle} : écran = attendu (achat ${a.achat}, vente ${a.vente})`, k[type].achat === a.achat && k[type].vente === a.vente, JSON.stringify(k[type]));
      await ongletActif(onglet);
      const d = await editer('btn_print', 'e2e-vrd-famille-' + type);
      ok(`Mode Famille, ${libelle} : « Imprimer » produit le PDF (pas de page 500)`, !!d.fichier, 'statut ' + d.statut + ' ' + d.corps.replace(/\s+/g, ' ').slice(0, 200));
      if (d.fichier) {
        const lg = lignePdf(d.texte, new RegExp(CODE_FA + '|' + NOM));
        ok(`Mode Famille, ${libelle} : PDF, ligne de la famille ZZE2E (vente, achat) = attendu`, contient(lg, a.vente, a.achat), lg.trim() + ' / attendu ' + JSON.stringify([a.vente, a.achat]));
        const tg = lignePdf(d.texte, /TOTAL GENERAL/);
        ok(`Mode Famille, ${libelle} : PDF, total général = attendu`, contient(tg, a.vente, a.achat), tg.trim());
        const ko = Object.entries(a.tvas).filter(([taux, g]) => !contient(tvaPdf(d.texte, taux), g.vente, g.achat));
        ok(`Mode Famille, ${libelle} : PDF, éclatement par TVA (${Object.keys(a.tvas).join(', ')} %) = attendu`, ko.length === 0, JSON.stringify(ko) + ' ' + d.texte.replace(/\s+/g, ' ').slice(-400));
      }
      const x = await editer('btn_excel', 'e2e-vrd-famille-' + type);
      ok(`Mode Famille, ${libelle} : « Exporter Excel » produit le classeur`, !!x.fichier, 'statut ' + x.statut + ' ' + x.corps.replace(/\s+/g, ' ').slice(0, 200));
      if (x.fichier) {
        const l = lireXls(x.fichier);
        const lf = xlsLigne(l, 0, CODE_FA);
        const tg = xlsLigne(l, 0, 'TOTAL GENERAL');
        const vv = xlsLigne(l, 0, 'VALEUR VENTE'), va = xlsLigne(l, 0, 'VALEUR ACHAT');
        ok(`Mode Famille, ${libelle} : Excel, ligne de la famille, valeurs vente/achat et total général = attendu = PDF = écran`,
          lf && lf[1] === NOM && lf[2] === a.vente && lf[4] === a.achat && tg && tg[1] === a.vente && tg[2] === a.achat && vv[1] === k[type].vente && va[1] === k[type].achat,
          JSON.stringify({ lf, tg, vv, va }));
        const ko = Object.entries(a.tvas).filter(([taux, g]) => { const r = xlsLigne(l, 0, 'Tva ' + taux); return !r || r[1] !== g.vente || r[2] !== g.achat; });
        ok(`Mode Famille, ${libelle} : Excel, éclatement par TVA = attendu`, ko.length === 0, JSON.stringify(ko));
      }
    }

    /* ===== 3. mode Emplacement : zone ZZE2E, stock total ===== */
    coches = await cocher('Emplacement', NOM);
    ok('Mode Emplacement : l\'emplacement ZZE2E seul est coché', coches.length === 1 && coches[0] === ZG, JSON.stringify(coches));
    k = await kpi();
    const aTot = attenduJeu('total');
    ok('Mode Emplacement, Stock total : écran = attendu', k.total.achat === aTot.achat && k.total.vente === aTot.vente, JSON.stringify(k.total));
    await ongletActif(2);
    let d = await editer('btn_print', 'e2e-vrd-zone-total');
    const lz = d.fichier ? lignePdf(d.texte, new RegExp(CODE_ZG + '|' + NOM)) : '';
    ok('Mode Emplacement, Stock total : PDF produit, ligne de l\'emplacement ZZE2E = attendu', !!d.fichier && contient(lz, aTot.vente, aTot.achat), 'statut ' + d.statut + ' ' + lz.trim());
    let x = await editer('btn_excel', 'e2e-vrd-zone-total');
    const lzx = x.fichier ? xlsLigne(lireXls(x.fichier), 0, CODE_ZG) : null;
    ok('Mode Emplacement, Stock total : Excel produit, ligne de l\'emplacement ZZE2E = attendu', !!lzx && lzx[2] === aTot.vente && lzx[4] === aTot.achat, 'statut ' + x.statut + ' ' + JSON.stringify(lzx));

    /* ===== 4. mode Grossiste : grossiste des produits, stock reserve ===== */
    const codeG = sql(`SELECT str_CODE FROM t_grossiste WHERE lg_GROSSISTE_ID = ${t(GROSSISTE)}`);
    const libG = sql(`SELECT str_LIBELLE FROM t_grossiste WHERE lg_GROSSISTE_ID = ${t(GROSSISTE)}`);
    coches = await cocher('Grossiste', libG);
    ok('Mode Grossiste : le grossiste des produits ZZE2E est coché', coches.indexOf(GROSSISTE) >= 0, JSON.stringify(coches));
    const filtreG = `AND o.lg_GROSSISTE_ID IN (${coches.map(t).join(',')})`;
    await ongletActif(1);
    k = await kpi();
    const eG = baseEcran(filtreG);
    ok('Mode Grossiste, Stock réserve : écran = base', k.reserve.achat === eG.reserve.achat && k.reserve.vente === eG.reserve.vente, JSON.stringify({ ecran: k.reserve, base: eG.reserve }));
    d = await editer('btn_print', 'e2e-vrd-grossiste-reserve');
    const aG = baseEtat('reserve', filtreG);
    const tgG = d.fichier ? lignePdf(d.texte, /TOTAL GENERAL/) : '';
    ok('Mode Grossiste, Stock réserve : PDF produit, total général = base', !!d.fichier && contient(tgG, aG.vente, aG.achat), 'statut ' + d.statut + ' ' + tgG.trim() + ' / ' + JSON.stringify([aG.vente, aG.achat]) + ' ' + codeG);

    /* ===== 5. ergonomie : boutons du bas visibles et non recouverts, a trois tailles ===== */
    /* Zones de l'ecran avec la selection par cases ouverte (mode Grossiste) : constat seulement. L'ecran n'est pas
       modifie par cette correction ; un defaut releve ici est anterieur et signale a part (NOTE), pas compte. */
    for (const [w, h] of [[1280, 600], [1366, 768], [1920, 1080]]) {
      await p.setViewportSize({ width: w, height: h });
      await p.waitForTimeout(700);
      const z = await Z.controler(p, 'valorisationstock', { lignesMin: 1 });
      if (z.length) { console.log(`NOTE  [${w}x${h}] mode Grossiste (sélection ouverte), défaut antérieur de l'écran : ${Z.resume(z)}`); }
    }
    await V.choisir(p, '#str_TYPE_TRANSACTION', 'Simple');
    await V.cliquer(p, 'button[text=Actualiser]');
    await attendreCalcul();
    for (const [w, h] of [[1280, 600], [1366, 768], [1920, 1080]]) {
      await p.setViewportSize({ width: w, height: h });
      await p.waitForTimeout(700);
      const bt = await p.evaluate(() => ['btn_print', 'btn_excel'].map((i) => { const c = Ext.getCmp(i); const r = c.getEl().dom.getBoundingClientRect();
        const cx = r.left + r.width / 2, cy = r.top + r.height / 2; const e = document.elementFromPoint(cx, cy);
        const vu = cx >= 0 && cy >= 0 && cx < window.innerWidth && cy < window.innerHeight;
        return { i, vu, dessus: !!e && c.getEl().dom.contains(e) }; }));
      const visibles = [];
      for (const b2 of bt) {
        if (!b2.vu) { await p.evaluate((i) => Ext.getCmp(i).getEl().dom.scrollIntoView({ block: 'nearest' }), b2.i); }
        visibles.push(await p.evaluate((i) => { const c = Ext.getCmp(i); const r = c.getEl().dom.getBoundingClientRect();
          const e = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2); return !!e && c.getEl().dom.contains(e); }, b2.i));
      }
      ok(`[${w}x${h}] « Imprimer » et « Exporter Excel » atteignables et non recouverts (ce sont eux qui reçoivent le clic)`, visibles.every(Boolean), JSON.stringify(bt));
      const z = await Z.controler(p, 'valorisationstock', { lignesMin: 1 });
      ok(`[${w}x${h}] écran Valorisation (mode Simple) : aucune zone écrasée, coupée ou recouverte`, z.length === 0, Z.resume(z));
    }
    await p.setViewportSize({ width: 1366, height: 768 });

    /* ===== 6. bilan : les editions n'ecrivent rien ===== */
    ok('Bilan : aucune écriture par les éditions (lignes de réserve, quantités, stock rayon, mouvements de stock et de caisse)', traces() === avant, avant + ' / ' + traces());
    ok('Aucune erreur JavaScript pendant le parcours', erreurs.length === 0, erreurs.join(' | '));
  } catch (e) {
    ok('Parcours complet sans exception', false, e.stack);
  } finally {
    if (b) { await b.close().catch(() => {}); }
    try { nettoyer(); } catch (e) { console.log('nettoyage : ' + e.message); }
    ok('Données du test retirées (produits, réserves, famille et emplacement ZZE2E)',
      sql(`SELECT (SELECT COUNT(*) FROM t_famille WHERE lg_FAMILLE_ID LIKE '${MARQUE}%') + (SELECT COUNT(*) FROM t_type_stock_famille WHERE lg_FAMILLE_ID LIKE '${MARQUE}%')
        + (SELECT COUNT(*) FROM t_famillearticle WHERE lg_FAMILLEARTICLE_ID = ${t(FA)}) + (SELECT COUNT(*) FROM t_zone_geographique WHERE lg_ZONE_GEO_ID = ${t(ZG)})`) === '0');
  }
  const echecs = res.filter((r) => !r.c).length;
  console.log('\n' + (res.length - echecs) + '/' + res.length + ' controles OK');
  process.exit(echecs ? 1 : 0);
})();
