/* 22/12, DEMANDE MOBILE 86 : recherche « contient » par mots, sans ordre ; texte de recherche en parametre.
 *  1. produits (v1/vente/search) : mots dans le desordre = memes produits que la base ; total = lignes ; sans « % »,
 *     resultat inchange ; code exact et pagination ;
 *  2. clients (v1/client/all et lambda, mode=contient) : prenom puis nom, nom puis prenom, casse, accents, telephone avec
 *     ou sans espaces, nom et telephone ; « commence par » inchange ;
 *  3. commandes et lignes de BL : apostrophe et texte construit expres ; resultat = base ; rien dans le journal ;
 *  4. bilan.
 * Lancement : BASE=http://localhost:PORT/prestige node src/test/e2e/mobile/test-demande86-recherche-2212.js */
const fs = require('fs');
const C = require('./commun-8788');
const { q, exec, ok } = C;
const M = 'ZZE2E86-', U = encodeURIComponent;
const s2 = (x) => x.replace(/'/g, "''");
const empreinte = () => ['t_client', 't_order', 't_order_detail', 't_bon_livraison', 't_bon_livraison_detail', 't_famille'].map((t) => t + '=' + q('SELECT COUNT(*) FROM ' + t)).join(' ');
/* produit dont le nom porte une apostrophe : aucune fiche n'est modifiee */
const [PRODUIT, NOM] = q("SELECT CONCAT(lg_FAMILLE_ID, '|', str_NAME) FROM t_famille WHERE str_STATUT = 'enable' AND str_NAME LIKE '%_''_%' AND str_NAME = str_DESCRIPTION AND str_NAME NOT LIKE '%|%' ORDER BY 1 LIMIT 1").split('|');
function retirer() {
  exec(`DELETE FROM t_client WHERE lg_CLIENT_ID LIKE '${M}%'; DELETE FROM t_bon_livraison_detail WHERE lg_BON_LIVRAISON_ID LIKE '${M}%'; DELETE FROM t_bon_livraison WHERE lg_BON_LIVRAISON_ID LIKE '${M}%';
    DELETE FROM t_order_detail WHERE lg_ORDER_ID LIKE '${M}%'; DELETE FROM t_order WHERE lg_ORDER_ID LIKE '${M}%';`);
}
(async () => {
  retirer();
  const avant = empreinte(), journal = C.E.JOURNAL_SERVEUR;
  try {
    const moi = await C.connexion(C.E.LOGIN), id = q(`SELECT lg_USER_ID FROM t_user WHERE str_LOGIN = '${C.E.LOGIN}'`), g = q("SELECT lg_GROSSISTE_ID FROM t_grossiste WHERE str_STATUT = 'enable' ORDER BY 1 LIMIT 1");
    /* 1 */
    const produits = async (query, plus) => (await moi('GET', 'v1/vente/search?start=0&limit=9999&query=' + U(query) + (plus || ''))).j;
    const ids = (j) => (j.data || []).map((x) => x.lgFAMILLEID).sort().join(',');
    const champs = ['f.int_CIP', 'g.str_CODE_ARTICLE', 'f.str_NAME', 'f.code_ean_fabriquant', 'f.int_EAN13'];
    const enBase = (cond) => q(`SET SESSION group_concat_max_len = 10000000; SELECT IFNULL(GROUP_CONCAT(DISTINCT f.lg_FAMILLE_ID ORDER BY f.lg_FAMILLE_ID), '') FROM t_famille f JOIN t_famille_grossiste g ON g.lg_FAMILLE_ID = f.lg_FAMILLE_ID JOIN t_famille_stock s ON s.lg_FAMILLE_ID = f.lg_FAMILLE_ID AND s.lg_EMPLACEMENT_ID = '1' WHERE f.str_STATUT = 'enable' AND f.lg_ZONE_GEO_ID IS NOT NULL AND ${cond}`);
    const tous = (mots) => mots.map((m) => '(' + champs.map((c) => `${c} LIKE '%${s2(m)}%'`).join(' OR ') + ')').join(' AND ');
    const noms = q("SELECT str_NAME FROM t_famille WHERE str_STATUT = 'enable' AND str_NAME REGEXP '^[A-Z]{4,} .*[0-9]{2,}' ORDER BY MD5(lg_FAMILLE_ID) LIMIT 12").split('\n');
    let bons = 0, non = '';
    for (const n of noms) {
      const w = n.split(/[\s%]+/).filter((x) => x.length > 1 && !/[_\\]/.test(x)), a = w[0].slice(0, 4), b = w[w.length - 1];
      const r1 = await produits('%' + a + '%' + b), r2 = await produits('%' + b + ' ' + a.toLowerCase()), att = enBase(tous([a, b]));
      if (ids(r1) === att.split(',').sort().join(',') && ids(r2) === ids(r1) && r2.total === r2.data.length && r1.total > 0) { bons++; } else { non += ` ${a}/${b}: ${r1.total} ${r2.total} base ${att ? att.split(',').length : 0}`; }
    }
    ok('1. Produits : deux mots dans les deux ordres = base, total = lignes (12 cas)', bons === noms.length && bons === 12, bons + '/12' + non);
    const deb = noms[0].slice(0, 4), sansJoker = await produits(deb);
    ok('1. Sans « % » : « commence par », inchangé', ids(sansJoker) === enBase('(' + champs.concat('f.lg_FAMILLE_ID').map((c) => `${c} LIKE '${deb}%'`).join(' OR ') + ')').split(',').sort().join(','), sansJoker.total);
    const cip = q("SELECT int_CIP FROM t_famille WHERE str_STATUT = 'enable' AND LENGTH(int_CIP) >= 7 ORDER BY 1 LIMIT 1 OFFSET 40"), scan = await produits(cip);
    ok('1. Code scanné : inchangé', scan.data[0].intCIP === cip, scan.total);
    const seuls = await produits('%'), vide = await produits('');
    ok('1. « % » seul : tous les produits, comme sans texte', seuls.total === vide.total && vide.total > 0, seuls.total + ' / ' + vide.total);
    const p1 = (await moi('GET', 'v1/vente/search?start=0&limit=5&query=' + U('%a%e'))).j, p2 = (await moi('GET', 'v1/vente/search?start=5&limit=5&query=' + U('%a%e'))).j, pt = await produits('%a%e');
    ok('1. Pagination : pages 1 et 2 = dix premières lignes de la liste entière', JSON.stringify(p1.data.concat(p2.data).map((x) => x.lgFAMILLEID)) === JSON.stringify(pt.data.slice(0, 10).map((x) => x.lgFAMILLEID)) && p1.total === pt.total, pt.total);

    /* 2 */
    const client = (n, prenom, nom, tel, adresse) => exec(`INSERT INTO t_client (lg_CLIENT_ID, str_CODE_INTERNE, str_FIRST_NAME, str_LAST_NAME, str_NUMERO_SECURITE_SOCIAL, str_TELEPHONE, str_ADRESSE, str_SEXE, str_STATUT, dt_CREATED, lg_TYPE_CLIENT_ID) VALUES ('${M}${n}', '${M}I${n}', '${prenom}', '${nom}', '${M}MAT${n}', ${tel ? `'${tel}'` : 'NULL'}, '${adresse || ''}', 'F', 'enable', NOW(), '6')`);
    client(1, 'ZZKOUASSI', 'Awa Hélène', '07 98 76 54 32'); client(2, 'ZZKOUASSI', 'Bintou', '0598765431'); client(3, 'Awa', 'ZZKONAN', null, '01 98 76 54 33');
    const cl = async (route, query, mode) => { const j = (await moi('GET', `v1/client/${route}?typeClientId=6&query=${U(query)}${mode ? '&mode=' + mode : ''}`)).j; return (j.data || []).map((x) => x.lgCLIENTID).filter((x) => x.startsWith(M)).map((x) => x.slice(M.length)).sort().join(','); };
    const attendus = [['zzkouassi awa', '1'], ['awa zzkouassi', '1'], ['helene ZZKOU', '1'], ['awa', '1,3'], ['zzkonan awa', '3'], ['awa bintou', ''], ['98765432', '1'], ['07 98 76 54 32', '1'], ['zzkouassi 98 76 54', '1,2'], ['98 76 54 32 awa', '1'], ['05.98.76', '2'], ['zzkouassi zzkouassi', '1,2'], [' awa  zzkouassi ', '1'], [M + 'I2 bintou', '2']];
    for (const route of ['all', 'lambda']) {
      const r = []; for (const [x, att] of attendus) { const v = await cl(route, x, 'contient'); if (v !== att) { r.push(x + ' : ' + v + ' au lieu de ' + att); } }
      ok('2. Clients ' + route + ', « contient » : ' + attendus.length + ' recherches, chaque mot sans ordre, numéro avec ou sans espaces', r.length === 0, r.join(' ; '));
      ok('2. Clients ' + route + ', « commence par » : inchangé (ordre exigé)', await cl(route, 'zzkouassi awa') === '1' && await cl(route, 'awa zzkou') === '' && await cl(route, 'awa', 'commence') === '1,3' && await cl(route, 'ouassi') === '', '');
    }
    ok('2. Adresse cherchée seulement où elle l\'était (lambda)', await cl('lambda', '01 98 76', 'contient') === '3' && await cl('all', '01 98 76', 'contient') === '');
    ok('2. Matricule (all)', await cl('all', 'mat2 bintou', 'contient') === '2');

    /* 3 */
    const debut = fs.existsSync(journal) ? fs.statSync(journal).size : 0;
    exec(`INSERT INTO t_order (lg_ORDER_ID, str_REF_ORDER, int_LINE, lg_GROSSISTE_ID, lg_USER_ID, str_STATUT, dt_CREATED, dt_UPDATED, int_PRICE, recu, direct_import) VALUES ('${M}C1', '${M}C1', 1, '${g}', '${id}', 'is_Process', NOW(), NOW(), 0, 0, 0);
      INSERT INTO t_order_detail (lg_ORDERDETAIL_ID, lg_ORDER_ID, lg_FAMILLE_ID, lg_GROSSISTE_ID, int_NUMBER, int_PRICE, int_PRICE_DETAIL, int_PAF_DETAIL, str_STATUT, dt_CREATED, dt_UPDATED) VALUES ('${M}L1', '${M}C1', '${PRODUIT}', '${g}', 3, 3000, 1500, 1000, 'is_Process', NOW(), NOW());
      INSERT INTO t_bon_livraison (lg_BON_LIVRAISON_ID, str_REF_LIVRAISON, dt_DATE_LIVRAISON, int_MHT, int_TVA, int_HTTC, lg_ORDER_ID, str_STATUT, dt_CREATED, dt_UPDATED, lg_USER_ID, direct_import) VALUES ('${M}B1', '${M}B1', CURDATE(), 1, 0, 1, '${M}C1', 'enable', NOW(), NOW(), '${id}', 0);`);
    [PRODUIT, q(`SELECT lg_FAMILLE_ID FROM t_famille WHERE str_STATUT = 'enable' AND lg_FAMILLE_ID <> '${PRODUIT}' ORDER BY 1 LIMIT 1`)].forEach((f, i) => exec(`INSERT INTO t_bon_livraison_detail (lg_BON_LIVRAISON_DETAIL, lg_GROSSISTE_ID, lg_FAMILLE_ID, lg_BON_LIVRAISON_ID, int_QTE_CMDE, int_QTE_UG, int_QTE_RECUE, int_PAF, int_PRIX_VENTE, int_PA_REEL, str_STATUT, dt_CREATED, dt_UPDATED, int_QTE_MANQUANT, int_QTE_RETURN, int_INITSTOCK, lg_ZONE_GEO_ID)
      SELECT '${M}D${i}', '${g}', lg_FAMILLE_ID, '${M}B1', 5, 0, 5, 1000, 1500, 1000, 'enable', NOW(), NOW(), 0, 0, 0, lg_ZONE_GEO_ID FROM t_famille WHERE lg_FAMILLE_ID = '${f}'`));
    const textes = [[NOM, 1], [NOM.slice(0, NOM.indexOf("'") + 2), 1], [NOM.replace(' ', '%').toLowerCase(), 1], ['ZZABSENT\' OR \'1\'=\'1', 0], ['ZZABSENT\') OR (1=1) -- ', 0], ['ZZABSENT', 0]];
    for (const [t, n] of textes) {
      const l = (await moi('GET', 'v1/commande/list?start=0&limit=50&query=' + U(t))).j, b = (await moi('GET', `v1/commande/bon/items/${M}B1?start=0&limit=50&query=` + U(t))).j;
      const nc = Number(q(`SELECT COUNT(DISTINCT o.lg_ORDER_ID) FROM t_order o JOIN t_order_detail d ON d.lg_ORDER_ID = o.lg_ORDER_ID JOIN t_famille p ON p.lg_FAMILLE_ID = d.lg_FAMILLE_ID WHERE o.str_STATUT = 'is_Process' AND (o.str_REF_ORDER LIKE '${s2(t)}%' OR p.int_CIP LIKE '${s2(t)}%' OR p.str_NAME LIKE '${s2(t)}%')`));
      ok('3. « ' + t + ' » : commandes = base (' + nc + '), ' + n + ' ligne de BL, total = lignes', l.total === nc && (l.data || []).length === nc && (n === 0 ? nc === 0 : l.data.some((x) => JSON.stringify(x).includes(M + 'C1'))) && b.total === n && (b.data || []).length === n && (n === 0 || JSON.stringify(b.data[0]).includes(M + 'D0')), `commandes ${l.total}/${(l.data || []).length}, lignes ${b.total}/${(b.data || []).length}`);
    }
    const ref = (await moi('GET', 'v1/commande/list?start=0&limit=50&query=' + U(M + 'C1'))).j, tl = (await moi('GET', `v1/commande/bon/items/${M}B1?start=0&limit=50`)).j, sl = (await moi('GET', 'v1/commande/list?start=0&limit=50')).j;
    ok('3. Par référence, et sans texte : inchangé', ref.total === 1 && tl.total === 2 && tl.data.length === 2 && String(sl.total) === q("SELECT COUNT(DISTINCT o.lg_ORDER_ID) FROM t_order o JOIN t_order_detail d ON d.lg_ORDER_ID = o.lg_ORDER_ID WHERE o.str_STATUT = 'is_Process'"), [ref.total, tl.total, sl.total].join('/'));
    exec(`UPDATE t_order SET str_STATUT = 'passed' WHERE lg_ORDER_ID = '${M}C1'`);
    const pa = (await moi('GET', 'v1/commande/list/passees?start=0&limit=50&query=' + U(NOM))).j, pb = (await moi('GET', 'v1/commande/list/passees?start=0&limit=50&query=' + U('ZZABSENT\' OR \'1\'=\'1'))).j;
    ok('3. Commandes passées : même règle', String(pa.total) === q(`SELECT COUNT(DISTINCT o.lg_ORDER_ID) FROM t_order o JOIN t_order_detail d ON d.lg_ORDER_ID = o.lg_ORDER_ID JOIN t_famille p ON p.lg_FAMILLE_ID = d.lg_FAMILLE_ID WHERE o.str_STATUT = 'passed' AND p.str_NAME LIKE '${s2(NOM)}%'`) && pa.data.some((x) => JSON.stringify(x).includes(M + 'C1')) && pb.total === 0, pa.total + ' / ' + pb.total);
    const j = fs.existsSync(journal) ? fs.readFileSync(journal).subarray(debut).toString('utf8') : '';
    ok('3. Aucune erreur SQL dans le journal du serveur', fs.existsSync(journal) && !/SQLSyntax|QueryException|QuerySyntax|SQLGrammar/i.test(j), (j.match(/.*(SQLSyntax|QueryException|QuerySyntax|SQLGrammar).*/i) || [''])[0].slice(0, 200));
  } catch (x) {
    ok('Déroulé sans erreur', false, x.stack);
  } finally {
    retirer();
    ok('4. Bilan : base identique', empreinte() === avant, avant + ' => ' + empreinte());
    C.fin();
  }
})();
