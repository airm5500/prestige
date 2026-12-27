/* PLAN DU 27/12, POINT 1 : INVENTAIRE.
 *
 * Inventaire marque E2E-I27 (6 produits sans reserve, 2 emplacements, ecarts differents, 2 auteurs), ouvert par la
 * liste des inventaires, vrais clics :
 *  1. « + Réserve » dans la ligne : confirmation dans le bouton (rien avant le second clic), base : reserve creee, stock
 *     reserve 0, seuils 1 ; le bouton laisse la place a la MAJ, stock reserve affiche 0 ; aucun stock ni mouvement ;
 *     refus du serveur : deja en reserve, ligne inconnue, inventaire cloture, compte sans le droit ;
 *  2. « Imprimer les commentaires » sans filtre : les seules lignes commentees ;
 *  3. PDF des ecarts = base avec chaque filtre VIDE puis chaque filtre SEUL (emplacement, famille, grossiste, auteur,
 *     manquants, surplus), et le compteur « ecarts/nombre » d'accord ; delai < 15 s ;
 *  4. bulle d'ecart signee a l'ecran = compte − machine ;
 *  5. Excel des deux analyses : A4 paysage, une page en largeur, en-tetes repetes, en-tetes longs sur deux lignes,
 *     pourcentages a deux decimales, montants sans decimale.
 * 1280x600 : boutons entiers. Fiches, reserves et inventaire remis a l'identique.
 */
const { execFileSync, spawn } = require('child_process');
const fs = require('fs');
const path = require('path');
const A = require('../audits/commun');
const V = require('../outils/vues');
const ENV_E2E = require('../outils/poste');
const { ok, q, exec } = A;
const ID = 'E2E-I27', NOM = 'E2E I27 saisie', TMP = process.env.TEMP || '.';
const droit = require('../support/privilege-essai')(q, exec, ENV_E2E.LOGIN, 'P_INVENTAIRE_MAJ_RESERVE');
const USER = q(`SELECT lg_USER_ID FROM t_user WHERE str_LOGIN = '${ENV_E2E.LOGIN}'`);
const AUTRE = q(`SELECT lg_USER_ID FROM t_user WHERE str_STATUT = 'enable' AND lg_USER_ID <> '${USER}' ORDER BY lg_USER_ID LIMIT 1`);
const TOUTES = q(`SELECT f.lg_ZONE_GEO_ID FROM t_famille f JOIN t_famille_stock s ON s.lg_FAMILLE_ID = f.lg_FAMILLE_ID AND s.lg_EMPLACEMENT_ID = '1' AND s.int_NUMBER_AVAILABLE BETWEEN 8 AND 200
  WHERE f.str_STATUT = 'enable' AND f.bool_RESERVE IS NOT TRUE AND f.lg_ZONE_GEO_ID IS NOT NULL GROUP BY 1 ORDER BY COUNT(*) DESC LIMIT 12`).split(/\r?\n/);
const RETENUES = TOUTES.map((z) => [z, q(`SELECT f.lg_FAMILLE_ID, f.int_CIP, s.int_NUMBER_AVAILABLE, s.lg_FAMILLE_STOCK_ID, IFNULL(f.int_SEUIL_RESERVE, 'NULL'), IFNULL(f.int_SEUIL_MINI_RAYON, 'NULL'), IFNULL(f.bool_RESERVE + 0, 'NULL'), f.lg_FAMILLEARTICLE_ID, f.lg_GROSSISTE_ID
  FROM t_famille f JOIN t_famille_stock s ON s.lg_FAMILLE_ID = f.lg_FAMILLE_ID AND s.lg_EMPLACEMENT_ID = '1' AND s.str_STATUT = 'enable' AND s.int_NUMBER_AVAILABLE BETWEEN 8 AND 200
  WHERE f.str_STATUT = 'enable' AND f.lg_ZONE_GEO_ID = '${z}' AND COALESCE(f.bool_RESERVE, 0) = 0 AND COALESCE(f.bool_DECONDITIONNE, 0) = 0 AND f.int_CIP REGEXP '^[0-9]{7}$' AND f.int_PRICE > 0 AND f.int_PAF > 0
  AND f.lg_FAMILLEARTICLE_ID IS NOT NULL AND f.lg_GROSSISTE_ID IS NOT NULL AND NOT EXISTS (SELECT 1 FROM t_type_stock_famille t WHERE t.lg_FAMILLE_ID = f.lg_FAMILLE_ID AND t.lg_TYPE_STOCK_ID = '2')
  AND (SELECT COUNT(*) FROM t_famille_stock x WHERE x.lg_FAMILLE_ID = f.lg_FAMILLE_ID AND x.lg_EMPLACEMENT_ID = '1') = 1
  GROUP BY f.lg_GROSSISTE_ID, f.lg_FAMILLE_ID ORDER BY ROW_NUMBER() OVER (PARTITION BY f.lg_GROSSISTE_ID ORDER BY f.int_CIP), f.int_CIP LIMIT 3`).split(/\r?\n/).filter(Boolean).map((l) => l.split('\t'))]).filter((l) => l[1].length === 3).slice(0, 2);
const ZONES = RETENUES.map((r) => r[0]), P = RETENUES.flatMap((r) => r[1]);
const IDS = P.map((x) => `'${x[0]}'`).join(',');
const ECARTS = [-3, 2, 0, 5, -1, -4], AUTEUR = [USER, AUTRE, USER, AUTRE, USER, USER], COMMENT = ['casse vitrine', '', 'à recompter', '', '', ''];
const retirer = () => exec(`DELETE FROM t_inventaire_famille WHERE lg_INVENTAIRE_ID = '${ID}'; DELETE FROM t_inventaire WHERE lg_INVENTAIRE_ID = '${ID}';`
  + `DELETE FROM t_type_stock_famille WHERE lg_TYPE_STOCK_ID = '2' AND lg_FAMILLE_ID IN (${IDS});`
  + P.map((x) => `UPDATE t_famille SET bool_RESERVE = ${x[6]}, int_SEUIL_RESERVE = ${x[4]}, int_SEUIL_MINI_RAYON = ${x[5]} WHERE lg_FAMILLE_ID = '${x[0]}';`).join(''));
const reserve = (x) => q(`SELECT CONCAT_WS('/', f.bool_RESERVE + 0, IFNULL(f.int_SEUIL_RESERVE, 'N'), IFNULL(f.int_SEUIL_MINI_RAYON, 'N'), (SELECT IFNULL(GROUP_CONCAT(CONCAT(t.lg_EMPLACEMENT_ID, ':', t.int_NUMBER, ':', t.str_STATUT)), '-') FROM t_type_stock_famille t WHERE t.lg_FAMILLE_ID = f.lg_FAMILLE_ID AND t.lg_TYPE_STOCK_ID = '2')) FROM t_famille f WHERE f.lg_FAMILLE_ID = '${x[0]}'`);
const stocks = () => q(`SELECT CONCAT((SELECT GROUP_CONCAT(int_NUMBER_AVAILABLE ORDER BY lg_FAMILLE_STOCK_ID) FROM t_famille_stock WHERE lg_FAMILLE_ID IN (${IDS})), '|', (SELECT COUNT(*) FROM t_mouvement_reserve WHERE lg_FAMILLE_ID IN (${IDS})), '|', (SELECT COUNT(*) FROM HMvtProduit))`);
const pdfTexte = (octets, nom) => { const f = path.join(TMP, nom); fs.writeFileSync(f, octets); return execFileSync('pdftotext', ['-raw', f, '-'], { encoding: 'utf8' }).replace(/\s+/g, ' '); };

(async () => {
  ok('Jeu d\'essai : 6 produits sans réserve sur 2 emplacements, 2 auteurs', P.length === 6 && !!AUTRE, P.length);
  if (P.length < 6) { process.exit(1); }
  retirer();
  exec(`INSERT INTO t_inventaire (lg_INVENTAIRE_ID, str_NAME, str_DESCRIPTION, str_TYPE, str_STATUT, dt_CREATED, dt_UPDATED, lg_USER_ID, lg_EMPLACEMENT_ID) VALUES ('${ID}', '${NOM}', '${NOM}', 'emplacement', 'enable', NOW(), NOW(), '${USER}', '1');`
    + P.map((x, i) => `INSERT INTO t_inventaire_famille (lg_INVENTAIRE_ID, lg_FAMILLE_ID, int_NUMBER, int_NUMBER_INIT, str_STATUT, dt_CREATED, dt_UPDATED, bool_INVENTAIRE, str_UPDATED_ID, lg_FAMILLE_STOCK_ID, str_COMMENTAIRE)`
      + ` VALUES ('${ID}', '${x[0]}', ${Number(x[2]) + ECARTS[i]}, ${x[2]}, 'enable', NOW(), NOW(), 1, '${AUTEUR[i]}', '${x[3]}', ${COMMENT[i] ? "'" + COMMENT[i] + "'" : 'NULL'});`).join(''));
  const ligneId = (x) => q(`SELECT lg_INVENTAIRE_FAMILLE_ID FROM t_inventaire_famille WHERE lg_INVENTAIRE_ID = '${ID}' AND lg_FAMILLE_ID = '${x[0]}'`);
  let sess = null;
  try {
    droit.accorder();
    sess = await A.connecter();
    const { p, erreurs } = sess, ctx = p.context();
    await p.setViewportSize({ width: 1280, height: 600 });
    const poster = (id) => p.evaluate(async (x) => { const r = await fetch('../api/v1/inventaire/ligne/creer-reserve', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ lg_INVENTAIRE_FAMILLE_ID: x }) }); return { http: r.status, t: (await r.text()).slice(0, 200) }; }, id);
    const pere = await V.menuParent(p, 'inventaire');
    const menu = await p.evaluate(() => Ext.ComponentQuery.query('navigation')[0].getStore().getRootNode().findChild('id', 'inventaire', true).get('text'));
    await V.ouvrirMenu(p, pere, menu);
    await p.waitForFunction((id) => { const g = Ext.ComponentQuery.query('inventaire')[0]; return g && !g.getStore().isLoading() && g.getStore().findExact('lg_INVENTAIRE_ID', id) >= 0; }, ID, { timeout: 60000 });
    await p.waitForTimeout(600);
    await p.evaluate((id) => { const g = Ext.ComponentQuery.query('inventaire')[0]; const n = g.getView().getNode(g.getStore().findExact('lg_INVENTAIRE_ID', id));
      Array.from(n.querySelectorAll('[data-qtip^="Ouvrir l"]')).find((e) => !e.classList.contains('x-hide-display')).id = 'e2e-ouvrir'; }, ID);
    await p.click('#e2e-ouvrir');
    await p.waitForFunction(() => { const g = Ext.getCmp('gridpanelInventaireID'); return g && g.isVisible(true) && !g.getStore().isLoading() && g.getStore().getCount() === 6; }, null, { timeout: 60000 });
    await p.waitForTimeout(1500);

    /* ---------- 4. ecarts signes ---------- */
    const vue = (x) => p.evaluate((c) => { const g = Ext.getCmp('gridpanelInventaireID'), st = g.getStore(), i = st.findExact('int_CIP', c), r = st.getAt(i), cols = g.headerCt.getGridColumns();
      g.getView().focusRow(i); const cel = (k) => { const col = cols.find((x) => x.itemId === k || x.dataIndex === k), td = col && !col.isHidden() ? g.getView().getCell(r, col) : null; return td ? td.dom.textContent.replace(/\s+/g, ' ').trim() : null; };
      const b = g.getView().getNode(i).querySelector('.inv-reserve-creer'); if (b) { b.id = 'e2e-res-' + c; } const e = b && b.getBoundingClientRect();
      return { ecart: cel('int_QTE_SORTIE'), rappel: cel('colStockRappel'), maj: cel('colMajReserve'), bouton: b ? '#' + b.id : null, dans: !e || (e.left >= 0 && e.right <= window.innerWidth && e.width > 20) }; }, x[1]);
    const vues = []; for (const x of P) { vues.push(await vue(x)); }
    ok('4. Écart signé à l\'écran = compté − machine, ligne par ligne', vues.every((v, i) => (v.ecart || '').replace('−', '-').replace(/\s/g, '') === (ECARTS[i] > 0 ? '+' : '') + (ECARTS[i] || (v.ecart ? '0' : ''))), JSON.stringify(vues.map((v) => v.ecart)));
    ok('1. « + Réserve » sur chaque produit sans réserve, entier à 1280×600', vues.every((v) => !!v.bouton && v.dans), JSON.stringify(vues.map((v) => [v.maj, v.dans])));

    /* ---------- 1. creation ---------- */
    const s0 = stocks(), avantR = P.map(reserve);
    /* ancien code : pas de bouton ; les autres points sont quand meme controles */
    if (vues[0].bouton) {
    await p.click((await vue(P[0])).bouton);
    const conf = p.locator('.prestige-confirmer-icone').first();
    await conf.waitFor({ state: 'visible', timeout: 5000 });
    ok('1. Premier clic : « Créer la réserve ? » dans le bouton, rien en base', /Créer la réserve/.test(await conf.textContent()) && reserve(P[0]) === avantR[0], await conf.textContent());
    await p.waitForTimeout(600);
    const rep = p.waitForResponse((r) => /creer-reserve/.test(r.url()), { timeout: 20000 });
    await conf.click(); await (await rep).finished(); await p.waitForTimeout(700);
    const v1 = await vue(P[0]);
    ok('1. Second clic : réserve créée en base, stock réserve 0, seuils à 1', reserve(P[0]) === '1/1/1/1:0:enable', reserve(P[0]));
    ok('1. La ligne passe à la MAJ de réserve, stock réserve affiché 0, le bouton disparaît', !v1.bouton && v1.rappel === '0' && !/\+ Réserve/.test(v1.maj || ''), JSON.stringify(v1));
    ok('1. Les autres produits ne changent pas ; stocks et mouvements identiques', P.slice(1).every((x, i) => reserve(x) === avantR[i + 1]) && stocks() === s0);
    const r1 = await poster(ligneId(P[0])), r2 = await poster('999999999999');
    ok('1. Refus : produit déjà en réserve (409), ligne inconnue (404)', r1.http === 409 && r2.http === 404 && /déjà une réserve/.test(r1.t), JSON.stringify([r1, r2]));
    exec(`UPDATE t_inventaire SET str_STATUT = 'is_Closed' WHERE lg_INVENTAIRE_ID = '${ID}'`);
    const r3 = await poster(ligneId(P[1]));
    exec(`UPDATE t_inventaire SET str_STATUT = 'enable' WHERE lg_INVENTAIRE_ID = '${ID}'`);
    /* relecture : un autre poste cloture, ou cree la reserve (seuils 20 et 5), au meme moment */
    const tenir = (sql) => { const m = spawn('mariadb', [...ENV_E2E.MARIADB, ENV_E2E.BASE, '-N', '--unbuffered', '-e', `START TRANSACTION; ${sql} SELECT 'PRIS'; DO SLEEP(3); COMMIT;`]);
      return { pris: new Promise((f) => m.stdout.on('data', (d) => { if (/PRIS/.test(d)) { f(); } })), fin: new Promise((f) => m.on('exit', f)) }; };
    const t1 = tenir(`UPDATE t_inventaire SET str_STATUT = 'is_Closed' WHERE lg_INVENTAIRE_ID = '${ID}';`); await t1.pris;
    const r5 = await poster(ligneId(P[1])); await t1.fin;
    ok('1. Clôture en cours sur un autre poste : la création attend puis est refusée, rien d\'écrit', r5.http === 409 && reserve(P[1]) === avantR[1], JSON.stringify(r5) + reserve(P[1]));
    exec(`UPDATE t_inventaire SET str_STATUT = 'enable' WHERE lg_INVENTAIRE_ID = '${ID}'`);
    const t2 = tenir(`UPDATE t_famille SET bool_RESERVE = 1, int_SEUIL_RESERVE = 20, int_SEUIL_MINI_RAYON = 5 WHERE lg_FAMILLE_ID = '${P[3][0]}';`); await t2.pris;
    const r6 = await poster(ligneId(P[3])); await t2.fin;
    ok('1. Réserve créée au même moment par un autre poste : refus, ses seuils 20 et 5 gardés', r6.http === 409 && /^1\/20\/5\//.test(reserve(P[3])), JSON.stringify(r6) + reserve(P[3]));
    exec(`UPDATE t_famille SET bool_RESERVE = ${P[3][6]}, int_SEUIL_RESERVE = ${P[3][4]}, int_SEUIL_MINI_RAYON = ${P[3][5]} WHERE lg_FAMILLE_ID = '${P[3][0]}'`);
    ok('1. Refus : inventaire clôturé (409), rien d\'écrit', r3.http === 409 && reserve(P[1]) === avantR[1], JSON.stringify(r3));
    }

    /* ---------- 2. commentaires ---------- */
    const bt = await p.evaluate(() => { const c = Ext.getCmp('btn_print_commentaires'); const e = c && c.isVisible(true) && c.getEl().dom.getBoundingClientRect(); return e ? { g: e.left, d: e.right, l: window.innerWidth } : null; });
    ok('2. « Imprimer les commentaires » visible sans filtre, entier à 1280×600', !!bt && bt.g >= 0 && bt.d <= bt.l, JSON.stringify(bt));
    if (bt) {
    const t0 = Date.now();
    const [rc] = await Promise.all([ctx.waitForEvent('response', { predicate: (r) => /commentaires\/pdf/.test(r.url()), timeout: 30000 }), V.cliquer(p, '#btn_print_commentaires')]);
    const dC = Date.now() - t0, tc = pdfTexte(await (await ctx.request.get(rc.url())).body(), 'i27-com.pdf');
    for (const x of ctx.pages()) { if (x !== p) { await x.close().catch(() => {}); } }
    ok('2. PDF : les 2 lignes commentées avec leur texte, aucune autre, en moins de 15 s', P.every((x, i) => tc.includes(x[1]) === !!COMMENT[i]) && COMMENT.filter(Boolean).every((c) => tc.includes(c)) && dC < 15000, dC + ' ms ' + tc.slice(0, 250));
    }

    /* ---------- 3. ecarts : filtres vides puis un par un ---------- */
    const col = (x, k) => q(`SELECT ${k} FROM t_famille WHERE lg_FAMILLE_ID = '${x[0]}'`);
    const cas = [['tous vides', {}, () => true], ['emplacement', { P_ZONE_ID: ZONES[0] }, (x) => col(x, 'lg_ZONE_GEO_ID') === ZONES[0]], ['famille', { P_FAMILLEARTICLE_ID: P[3][7] }, (x) => x[7] === P[3][7]],
      ['grossiste', { P_GROSSISTE_ID: P[1][8] }, (x) => x[8] === P[1][8]], ['auteur', { lg_USER_ID: AUTRE }, (x, i) => AUTEUR[i] === AUTRE], ['manquants', { str_FILTER: 'manquant' }, (x, i) => ECARTS[i] < 0], ['surplus', { str_FILTER: 'surplus' }, (x, i) => ECARTS[i] > 0]];
    for (const [nom, f, garde] of cas) {
      const par = Object.assign({ lg_INVENTAIRE_ID: ID, P_ZONE_ID: '', P_FAMILLEARTICLE_ID: '', P_GROSSISTE_ID: '', str_FILTER: '', lg_USER_ID: '', showStock: 'true', showReserve: 'false' }, f), d = Date.now();
      const pdf = await ctx.request.get(V.BASE + '/api/v1/inventaire/ecarts/pdf?' + new URLSearchParams(par)), delai = Date.now() - d, t = pdfTexte(await pdf.body(), 'i27-ec.pdf');
      const n = await (await ctx.request.get(V.BASE + '/api/v1/inventaire/ecarts/nombre?' + new URLSearchParams(par))).json();
      const att = P.filter((x, i) => ECARTS[i] !== 0 && garde(x, i));
      const mal = P.filter((x) => t.includes(' ' + x[1] + ' ') !== att.includes(x)).map((x) => x[1]);
      const valeurs = att.every((x) => t.includes(' ' + x[1] + ' ' + (Number(x[2]) + ECARTS[P.indexOf(x)]) + ' '));
      ok(`3. Écarts, filtre ${nom} : ${att.length} ligne(s), PDF = base = compteur`, pdf.status() === 200 && !mal.length && valeurs && n.nombre === att.length && delai < 15000, JSON.stringify({ mal, n: n.nombre, delai }));
    }

    /* ---------- 5. Excel ---------- */
    for (const [nom, u] of [['simple', 'analyse-inventaire-excel'], ['avancée', 'analyse-inventaire-avancee-excel']]) {
      const x = await ctx.request.get(`${V.BASE}/api/v1/${u}?inventaireId=${ID}&inventaireName=E2E&filterType=all`), f = path.join(TMP, 'i27-' + u + '.xls');
      fs.writeFileSync(f, await x.body());
      /* fichier .xls : cellules et noms par xlrd, mise en page lue dans les enregistrements SETUP (A1) et WSBOOL (81) */
      const r = JSON.parse(execFileSync('python', ['-X', 'utf8', '-c', `
import xlrd,json,sys,struct
d=open(sys.argv[1],'rb').read()
w=xlrd.open_workbook(sys.argv[1],formatting_info=True)
def tous(m):
    o=[];i=d.find(m)
    while i>=0:
        o.append(i+4);i=d.find(m,i+1)
    return o
su=[struct.unpack('<6H',d[i:i+12]) for i in tous(bytes([0xa1,0,0x22,0]))]
wb=[struct.unpack('<H',d[i:i+2])[0] for i in tous(bytes([0x81,0,2,0]))]
titres=[n.scope for n in w.name_obj_list if n.name=='Print_Titles' or (n.builtin and n.name==chr(7))]
o=[]
for k,s in enumerate(w.sheets()):
    pct=set();mt=set();tete=None
    for r in range(s.nrows):
        if tete is None:
            if sum(1 for c in range(s.ncols) if s.cell_type(r,c)==1 and s.cell_value(r,c))>=3: tete=[str(x) for x in s.row_values(r)]
            continue
        for c in range(s.ncols):
            if s.cell_type(r,c)==2:
                h=tete[c].replace(chr(10),' ')
                f=w.format_map[w.xf_list[s.cell_xf_index(r,c)].format_key].format_str
                (pct if ('%' in h or h.startswith('Ratio') or h.startswith('Contribution')) else mt).add(f)
    x=su[k] if k<len(su) else (0,)*6
    o.append(dict(n=s.name,p=x[0],w=x[3],h=x[4],paysage=not (x[5]&2),fit=bool(k<len(wb) and wb[k]&0x100),t=k in titres,tete=[y for y in (tete or []) if y],pct=sorted(pct),mt=sorted(mt)))
print(json.dumps(o))`, f], { encoding: 'utf8' }));
      ok(`5. Excel analyse ${nom} : A4 paysage, une page en largeur, en-têtes répétés`, x.status() === 200 && r.length > 0 && r.every((s) => s.paysage && s.p === 9 && s.fit && s.w === 1 && s.h === 0 && s.t), JSON.stringify(r.map((s) => [s.n, s.paysage, s.p, s.w, s.h, s.fit, s.t])));
      ok(`5. Excel analyse ${nom} : en-têtes longs sur deux lignes, % à deux décimales, montants entiers`, r.every((s) => s.tete.every((h) => String(h).length <= 12 || !/ /.test(h) || /\n/.test(h)) && s.pct.every((k) => /0\.00/.test(k)) && s.mt.every((k) => !/\.0/.test(k))) && r.some((s) => s.pct.length), JSON.stringify(r.map((s) => [s.tete, s.pct, s.mt])));
    }

    /* ---------- 1. sans le droit ---------- */
    droit.reprendre(); droit.retirer();
    try {
      const s2 = await A.connecter();
      const r4 = await s2.p.evaluate(async (x) => { const r = await fetch('../api/v1/inventaire/ligne/creer-reserve', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ lg_INVENTAIRE_FAMILLE_ID: x }) }); return { http: r.status, t: (await r.text()).slice(0, 200) }; }, ligneId(P[2]));
      await s2.b.close();
      ok('1. Compte sans le droit : refusé (403), rien d\'écrit', r4.http === 403 && reserve(P[2]) === avantR[2], JSON.stringify(r4));
    } finally { droit.remettre(); }
    ok('Bilan : stocks et mouvements identiques à la fin', stocks() === s0);
    ok('Aucune erreur JavaScript', erreurs.length === 0, erreurs.join(' | '));
  } catch (e) {
    if (sess) { await sess.p.screenshot({ path: path.join(TMP, 'inventaire-2712-echec.png') }).catch(() => {}); }
    ok('Parcours sans exception', false, e.stack);
  } finally {
    if (sess) { await sess.b.close(); }
    droit.reprendre(); retirer();
  }
  process.exit(A.bilan() ? 1 : 0);
})();
