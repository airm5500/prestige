/* PLAN DU 24/12, POINT 4 : MENU DES GROSSISTES SANS JSP, MEMES RESULTATS.
 * Par le menu, a 1280×600 : creation puis modification par les vrais champs, impression, suppression (bouton masque,
 * affiche pour l'essai). Rapprochement ancien / nouveau, dans la meme session :
 *  - listes villes et types de reglement : filtres vides, puis chacun seul ;
 *  - colonnes ecrites en base par la creation et la modification : REST de l'ecran = JSP ;
 *  - messages : creation, code deja pris, suppression (libre, inconnu, deja utilise) ;
 *  - PDF : memes lignes, sans recherche et avec recherche ; delai plafonne.
 * Donnees d'essai : grossistes au code ZZE2E..., retires a la fin. */
const { chromium } = require('playwright-core');
const fs = require('fs');
const path = require('path');
const { execFileSync } = require('child_process');
const ENV_E2E = require('../outils/poste');
const V = require('../outils/vues');
const res = [];
function ok(n, c, d) { res.push({ n, c: !!c }); console.log((c ? 'PASS' : 'FAIL') + '  ' + n + (d !== undefined ? '  [' + String(d).slice(0, 600) + ']' : '')); }
const q = (s) => execFileSync('mariadb', [...ENV_E2E.MARIADB, '--default-character-set=utf8mb4', ENV_E2E.BASE, '-sN', '--raw', '-e', s], { encoding: 'utf8' }).replace(/\r/g, '').trim();
const F = require('../outils/fiches-essai')('ZZE2EGROS');
const M = 'ZZE2E' + Date.now().toString(36).slice(-5).toUpperCase();
const PLAFOND_PDF_MS = 15000;
const W = '../webservices/configmanagement/', A = '../api/v1/';
const COLS = q("SELECT GROUP_CONCAT(COLUMN_NAME ORDER BY ORDINAL_POSITION) FROM information_schema.COLUMNS WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 't_grossiste'").split(',')
  .filter((c) => !['lg_GROSSISTE_ID', 'str_CODE', 'str_LIBELLE', 'dt_CREATED', 'dt_UPDATED'].includes(c));
/* idrepartiteur non saisi : NULL par l'API de creation (deja en service), vide par la JSP ; meme sens */
const BASE_JSP = process.env.E2E_BASE_JSP || 'capitale', DEBUT = Date.now(), DOMAINES = process.env.E2E_DOMAINES || 'D:/payara5/payara5/glassfish/domains';
const ligne = (code) => q(`SELECT CONCAT_WS('|', ${COLS.map((c) => `CONCAT('${c}=', IFNULL(CONVERT(${c === 'idrepartiteur' ? `NULLIF(${c}, '')` : c} USING utf8mb4), 'NULL'))`).join(',')}) FROM t_grossiste WHERE str_CODE = '${code}'`);
const ecarts = () => { const a = ligne(M + 'E').split('|'), b = ligne(M + 'J').split('|'); return a.map((x, i) => (x === b[i] ? '' : x + ' // ' + b[i])).filter(Boolean).join(' ; '); };
const ident = (code) => q(`SELECT lg_GROSSISTE_ID FROM t_grossiste WHERE str_CODE = '${code}'`);

(async () => {
  const total = q('SELECT COUNT(*) FROM t_grossiste');
  const b = await ENV_E2E.lancer(chromium);
  try {
    const p = await (await b.newContext({ viewport: { width: 1280, height: 600 } })).newPage();
    const err = [], jsp = []; let suivre = true;
    p.on('pageerror', (e) => err.push(e.message));
    p.context().on('request', (r) => { if (suivre && /\/webservices\/.*\.jsp/.test(r.url())) { jsp.push(r.url().replace(/^.*webservices\//, '').replace(/\?.*$/, '')); } });
    const appel = (url, corps) => p.evaluate(async ([u, c]) => { const r = await fetch(u, c ? { method: 'POST', headers: { 'Content-Type': 'application/x-www-form-urlencoded; charset=UTF-8' }, body: new URLSearchParams(c).toString() } : {}); const jeu = ((r.headers.get('content-type') || '').match(/charset=([\w-]+)/i) || [])[1] || 'utf-8'; return Ext.JSON.decode(new TextDecoder(jeu).decode(await r.arrayBuffer()).trim()); }, [url, corps || null]);
    await V.connexion(p, ENV_E2E.LOGIN, 'e2etest');
    await V.ouvrirEcran(p, 'PARAMETRAGES', 'Gerer Grossistes', 'grossistemanager');
    await p.waitForFunction(() => { const g = Ext.ComponentQuery.query('grossistemanager')[0]; return g && !g.getStore().isLoading() && g.getStore().getCount() > 0; }, null, { timeout: 60000 });
    /* l'ecran est heberge dans un onglet « Liste » : son identifiant n'est pas fixe */
    const GID = await p.evaluate(() => Ext.ComponentQuery.query('grossistemanager')[0].getEl().id);
    jsp.length = 0;

    /* 1. creation par l'ecran */
    const saisir = async (id, t) => { const x = p.locator('#' + await p.evaluate((i) => Ext.getCmp(i).inputEl.id, id)); await x.scrollIntoViewIfNeeded(); await x.click(); await p.keyboard.press('Control+A'); await p.keyboard.type(String(t)); };
    const choisir = async (id, texte) => {
      const t = p.locator('#' + await p.evaluate((i) => Ext.getCmp(i).getEl().down('.x-form-arrow-trigger').id || (Ext.getCmp(i).getEl().down('.x-form-arrow-trigger').dom.id = 'fl-' + i), id));
      await t.scrollIntoViewIfNeeded(); await t.click();
      await p.waitForFunction((i) => { const c = Ext.getCmp(i); return c.isExpanded && !c.getStore().isLoading() && c.getStore().getCount() > 0; }, id, { timeout: 15000 });
      const n = await p.evaluate((i) => Ext.getCmp(i).getStore().getCount(), id);
      await p.locator('#' + await p.evaluate((i) => Ext.getCmp(i).getPicker().id, id) + ' .x-boundlist-item').filter({ hasText: new RegExp('^\\s*' + texte.replace(/[.*+?^${}()|[\]\\]/g, '\\$&') + '\\s*$') }).first().click();
      return n;
    };
    const villes = q("SELECT lg_VILLE_ID, STR_NAME FROM t_ville WHERE str_STATUT = 'enable' ORDER BY lg_VILLE_ID").split('\n').map((l) => l.split('\t'));
    const seules = villes.filter((v) => v[1] && villes.filter((w) => w[1].trim() === v[1].trim()).length === 1), v1 = seules[0], v2 = seules[1];
    const nTypes = Number(q('SELECT COUNT(*) FROM t_type_reglement WHERE str_FLAG IS NOT NULL'));
    const S = { str_LIBELLE: M + ' ECRAN', str_DESCRIPTION: M + ' DESCRIPTION', str_ADRESSE_RUE_1: 'RUE UN', str_ADRESSE_RUE_2: 'RUE DEUX', str_CODE_POSTAL: '01 BP 7', str_BUREAU_DISTRIBUTEUR: 'BUREAU 3', str_MOBILE: '0102030405', str_TELEPHONE: '2720212223', int_DELAI_REGLEMENT_AUTORISE: '30', int_DELAI_REAPPROVISIONNEMENT: '3', int_COEF_SECURITY: '2', int_DATE_BUTOIR_ARTICLE: '20' };
    await p.locator('#' + GID + ' .x-btn').filter({ hasText: 'Créer' }).first().click();
    await p.waitForFunction(() => Ext.getCmp('str_CODE') && Ext.getCmp('str_CODE').rendered, null, { timeout: 20000 });
    const remplir = async (code, o, ville, type) => {
      await saisir('str_CODE', code);
      for (const k of Object.keys(o)) { await saisir(k, o[k]); }
      const n = [await choisir('lg_TYPE_REGLEMENT_ID', type), await choisir('lg_VILLE_ID', ville)];
      return n;
    };
    const lus = await remplir(M + 'E', S, v1[1], 'Cheques');
    ok('Listes de l\'écran complètes : types de règlement et villes', lus[0] === nTypes && lus[1] === villes.length, lus.join('/') + ' attendu ' + nTypes + '/' + villes.length);
    const autres = await p.evaluate(() => { const o = {}; ['dbl_CHIFFRE_DAFFAIRE', 'groupeId', 'idrepartiteur', 'str_URL_PHARMAML', 'str_CODE_RECEPTEUR_PHARMA', 'str_ID_RECEPTEUR_PHARMA', 'str_OFFICINE_ID'].forEach((i) => { const v = Ext.getCmp(i).getValue(); o[i] = v === null || v === undefined ? '' : String(v); }); return o; });
    const enregistrer = async (re) => {
      const f = p.locator('.x-window:visible').filter({ has: p.locator('#' + await p.evaluate(() => Ext.getCmp('str_CODE').id)) }).first();
      const r = p.waitForResponse((x) => re.test(x.url()), { timeout: 30000 });
      await f.locator('.x-btn:visible').filter({ hasText: /^\s*(Enregistrer|Valider)\s*$/ }).first().click();
      const o = JSON.parse(await (await r).text());
      await p.locator('.x-message-box .x-btn:visible').filter({ hasText: 'OK' }).first().click({ timeout: 15000 });
      await p.waitForTimeout(600);
      return o;
    };
    const crE = await enregistrer(/grossistes\/create/);
    suivre = false;
    const corps = (code, lib, o, ville, type) => Object.assign({ lg_GROSSISTE_ID: '', str_CODE: code }, o, { str_LIBELLE: lib }, autres, { lg_VILLE_ID: ville, lg_TYPE_REGLEMENT_ID: type });
    const crJ = await appel(W + 'grossiste/ws_transaction.jsp?mode=create', corps(M + 'J', M + ' JSP', S, v1[0], '2'));
    const E = ident(M + 'E'), J = ident(M + 'J');
    ok('Création : même message', crE.success === crJ.success && crE.errors === crJ.errors && crE.success === '1', JSON.stringify([crE, crJ]));
    ok('Création : mêmes colonnes en base (' + COLS.length + ')', E && ligne(M + 'E') === ligne(M + 'J'), ecarts());
    ok('Création : les valeurs saisies sont bien en base', ligne(M + 'E').includes('str_TELEPHONE=2720212223') && ligne(M + 'E').includes('lg_VILLE_ID=' + v1[0] + '|') && ligne(M + 'E').includes('lg_TYPE_REGLEMENT_ID=2|'));
    const dE = await appel(A + 'grossistes/create', corps(M + 'E', 'DOUBLE', S, v1[0], '2')), dJ = await appel(W + 'grossiste/ws_transaction.jsp?mode=create', corps(M + 'E', 'DOUBLE', S, v1[0], '2'));
    ok('Code déjà pris : même refus, même message, rien de créé', dE.success === '0' && dE.success === dJ.success && dE.errors === dJ.errors && q(`SELECT COUNT(*) FROM t_grossiste WHERE str_CODE = '${M}E'`) === '1', JSON.stringify([dE, dJ]));
    suivre = true;

    /* 2. modification par l'ecran */
    await p.locator('#' + await p.evaluate(() => Ext.getCmp('rechecher').inputEl.id)).fill(M);
    await p.locator('#' + GID + ' .x-btn').filter({ hasText: 'rechercher' }).first().click();
    await p.waitForFunction(() => { const s = Ext.ComponentQuery.query('grossistemanager')[0].getStore(); return !s.isLoading() && s.getCount() === 2; }, null, { timeout: 20000 });
    await p.waitForTimeout(500);
    const icone = async (id, re) => (await p.evaluateHandle(([i, t]) => { const g = Ext.ComponentQuery.query('grossistemanager')[0], r = g.getStore().findExact('lg_GROSSISTE_ID', i);
      return [...g.getView().getNode(r).querySelectorAll('.x-action-col-icon')].find((x) => new RegExp(t, 'i').test(x.getAttribute('data-qtip') || '')) || null; }, [id, re])).asElement();
    await (await icone(E, '^(modifier|editer|[ée]diter|edit|modification)')).click();
    await p.waitForFunction((c) => Ext.getCmp('str_CODE') && Ext.getCmp('str_CODE').rendered && Ext.getCmp('str_CODE').getValue() === c, M + 'E', { timeout: 20000 });
    await p.waitForTimeout(1200);
    const lib = await p.evaluate(() => [Ext.getCmp('lg_VILLE_ID').getRawValue(), Ext.getCmp('lg_TYPE_REGLEMENT_ID').getRawValue()]);
    ok('Modification : la ville et le type de règlement s\'ouvrent avec leur nom', lib[0] === v1[1] && lib[1] === 'Cheques', lib.join(' / '));
    const S2 = Object.assign({}, S, { str_DESCRIPTION: M + ' MODIFIE', str_ADRESSE_RUE_1: 'AUTRE RUE', str_TELEPHONE: '2720999999', int_DELAI_REGLEMENT_AUTORISE: '45', int_COEF_SECURITY: '4' });
    await remplir(M + 'E', S2, v2[1], 'Virement');
    const moE = await enregistrer(/grossistes\/update/);
    suivre = false;
    const moJ = await appel(W + 'grossiste/ws_transaction.jsp?mode=update', Object.assign(corps(M + 'J', M + ' JSP', S2, v2[0], '6'), { lg_GROSSISTE_ID: J }));
    ok('Modification : même message', moE.success === '1' && moE.success === moJ.success && moE.errors === moJ.errors, JSON.stringify([moE, moJ]));
    ok('Modification : mêmes colonnes en base', ligne(M + 'E') === ligne(M + 'J') && ligne(M + 'E').includes('lg_VILLE_ID=' + v2[0] + '|'), ecarts());

    /* 3. listes : ancien = nouveau, filtres vides puis chacun seul */
    const tout = async (url, cle) => { const l = []; for (let s = 0; s < 400; s += 20) { const o = await appel(url + (url.includes('?') ? '&' : '?') + 'start=' + s + '&limit=20'); if (s && s >= Number(o.total)) { break; } l.push(...o.results); if (l.length >= Number(o.total)) { break; } } return l.map((x) => cle.map((c) => x[c] === undefined || x[c] === null ? '' : x[c]).join('|')).sort(); };
    const cV = ['lg_VILLE_ID', 'STR_NAME', 'str_CODE', 'STR_CODE_POSTAL', 'STR_BUREAU_DISTRIBUTEUR', 'str_STATUT'], cT = ['lg_TYPE_REGLEMENT_ID', 'str_NAME', 'str_DESCRIPTION'];
    const meme = (n, x, y, min) => ok(n, x.join('\n') === y.join('\n') && x.length >= min, x.length + ' / ' + y.length + (x.join() === y.join() ? '' : ' ' + x.filter((l) => !y.includes(l)).concat(y.filter((l) => !x.includes(l))).slice(0, 4).join(' ; ')));
    meme('Villes, sans filtre : mêmes lignes', await tout(W + 'ville/ws_data.jsp', cV), await tout(A + 'common/referentiel/villes', cV), 1);
    meme('Villes, recherche vide : mêmes lignes', await tout(W + 'ville/ws_data.jsp?search_value=', cV), await tout(A + 'common/referentiel/villes?search_value=', cV), 1);
    meme('Villes, recherche d\'un nom entier : mêmes lignes', await tout(W + 'ville/ws_data.jsp?search_value=' + encodeURIComponent(v1[1]), cV), await tout(A + 'common/referentiel/villes?search_value=' + encodeURIComponent(v1[1]), cV), 1);
    const T = '../webservices/sm_user/typereglement/ws_data.jsp', TR = A + 'common/referentiel/types-reglement';
    const bout = v1[1].trim().slice(1, 4);
    meme('Villes, morceau de nom « ' + bout + ' » : mêmes lignes', await tout(W + 'ville/ws_data.jsp?search_value=' + encodeURIComponent(bout), cV), await tout(A + 'common/referentiel/villes?search_value=' + encodeURIComponent(bout), cV), 1);
    meme('Villes, identifiant seul : mêmes lignes', await tout(W + 'ville/ws_data.jsp?lg_VILLE_ID=' + v2[0], cV), await tout(A + 'common/referentiel/villes?lg_VILLE_ID=' + v2[0], cV), 1);
    meme('Villes, identifiant « ALL » : mêmes lignes', await tout(W + 'ville/ws_data.jsp?lg_VILLE_ID=ALL', cV), await tout(A + 'common/referentiel/villes?lg_VILLE_ID=ALL', cV), 1);
    const globales = await p.evaluate(() => [window.url_services_data_ville, window.url_services_data_typereglement].map(String));
    ok('Les adresses partagées avec les autres écrans ne sont pas remplacées', globales.every((u) => u === 'undefined' || /\.jsp$/.test(u)), globales.join(' ; '));
    for (const [n, f, min] of [['sans filtre', '', 1], ['tous vides', '?query=&search_value=&lg_TYPE_REGLEMENT_ID=&str_FLAG=', 1], ['query seul', '?query=C', 1], ['search_value seul', '?search_value=M', 1], ['query l\'emporte', '?query=&search_value=M', 1], ['identifiant seul', '?lg_TYPE_REGLEMENT_ID=6', 1], ['indicateur 1', '?str_FLAG=1', 1], ['indicateur 0', '?str_FLAG=0', 1], ['rien ne correspond', '?query=ZZZZ', 0]]) {
      meme('Types de règlement, ' + n + ' : mêmes lignes', await tout(T + f, cT), await tout(TR + f, cT), min);
    }

    /* 4. PDF */
    const texte = async (url) => { const o = await p.evaluate(async (u) => { const r = await fetch(u), x = new Uint8Array(await r.arrayBuffer()); let s = ''; for (let i = 0; i < x.length; i += 8192) { s += String.fromCharCode.apply(null, x.subarray(i, i + 8192)); } return { statut: r.status, type: r.headers.get('content-type'), b64: btoa(s), url: r.url }; }, url);
      const f = path.join(ENV_E2E.TMP, 'e2e-grossistes-' + M + '.pdf'); 
      /* la JSP depose son PDF dans le dossier fixe par la configuration du poste (celui de domain1) puis y redirige : sur un
         autre domaine la redirection repond 404 ; le fichier est lu sur le disque, et lui seul est efface */
      let octets = Buffer.from(o.b64, 'base64'); const depose = (o.url.match(/liste_grossiste_\d+\.pdf$/) || [])[0];
      if (depose) {
        const trouves = fs.readdirSync(DOMAINES).map((d) => path.join(DOMAINES, d, 'applications/prestige/data/reports/pdf', depose)).filter((x) => fs.existsSync(x) && fs.statSync(x).mtimeMs >= DEBUT);
        if (trouves.length !== 1) { throw new Error('PDF de la JSP introuvable : ' + depose + ' (' + trouves.length + ')'); }
        octets = fs.readFileSync(trouves[0]); fs.unlinkSync(trouves[0]);
      }
      if (octets.subarray(0, 4).toString() !== '%PDF') { throw new Error('Pas un PDF : ' + o.statut + ' ' + o.type + ' ' + o.url); }
      fs.writeFileSync(f, octets);
      try { return execFileSync('pdftotext', ['-layout', f, '-'], { encoding: 'utf8' }).split(/\r?\n/).map((l) => l.replace(/\s+/g, ' ').trim()).filter((l) => l && !/\d{1,2}:\d{2}/.test(l)); } finally { fs.unlinkSync(f); } };
    /* la JSP se connecte par la configuration du poste (base BASE_JSP), l'application par sa source de donnees (BASE) :
       chaque PDF doit montrer les grossistes de sa base, et les deux PDF etre identiques partout ou les bases le sont */
    const liste = (base, r) => q(`SELECT CONCAT_WS('|', IFNULL(t.str_CODE, ''), IFNULL(t.str_DESCRIPTION, ''), IFNULL(t.str_CODE_POSTAL, ''), IFNULL(t.str_TELEPHONE, ''), IFNULL(v.STR_NAME, ''), t.dbl_CHIFFRE_DAFFAIRE) FROM ${base}.t_grossiste t JOIN ${base}.t_ville v ON v.lg_VILLE_ID = t.lg_VILLE_ID WHERE t.str_STATUT = 'enable' AND (t.str_LIBELLE LIKE '${r}%' OR t.str_CODE LIKE '${r}%') ORDER BY 1`).split('\n').filter(Boolean);
    const jsp0 = (r) => texte(W + 'grossiste/ws_generate_pdf.jsp?search_value=' + r), rest0 = (r) => texte(A + 'grossistes/pdf?search_value=' + r);
    const prop = (l) => l.filter((x) => !x.includes(M)), seulement = (a, c) => a.filter((x) => !c.includes(x));
    let compares = 0, lignesComparees = 0; const ecPdf = [];
    for (const r of 'ABCDEFGHIJKLMNOPQRSTUVWXYZ'.split('')) {
      const a = liste(BASE_JSP, r), c = liste(ENV_E2E.BASE, r);
      if (compares >= 8 || !a.length || a.join('\n') !== c.join('\n')) { continue; }
      const x = await jsp0(r), y = await rest0(r); compares++; lignesComparees += a.length;
      if (x.length <= a.length || x.join('\n') !== y.join('\n')) { ecPdf.push(r + ' ' + x.length + '/' + y.length + ' ' + seulement(x, y).concat(seulement(y, x)).slice(0, 3).join(' ; ')); }
    }
    /* bases trop differentes (plaque et capitale) : la JSP n'est pas un temoin, le PDF est compare a sa propre base
       (telephone : 8 premiers chiffres, un numero long passe a la ligne) */
    const temoin = compares >= 3;
    if (temoin) {
    ok('PDF avec recherche : JSP et API identiques, en-tête compris, partout où les deux bases ont les mêmes grossistes', compares >= 3 && ecPdf.length === 0, compares + ' recherches, ' + lignesComparees + ' grossistes ' + ecPdf.join(' | '));
    const x0 = await jsp0(''), y0 = prop(await rest0('')), dBase = seulement(liste(BASE_JSP, ''), liste(ENV_E2E.BASE, '')).concat(seulement(prop(liste(ENV_E2E.BASE, '')), liste(BASE_JSP, '')));
    const dPdf = seulement(x0, y0).concat(seulement(y0, x0)), inexplique = dPdf.filter((l) => !dBase.some((d) => l.startsWith(d.split('|')[0].replace(/\s+/g, ' ').trim())));
    ok('PDF sans recherche : seuls diffèrent les grossistes différents entre les deux bases', x0.length > 5 && y0.length > 5 && inexplique.length === 0, dPdf.length + ' ligne(s) différente(s), ' + dBase.length + ' grossiste(s) différent(s) ' + inexplique.slice(0, 4).join(' ; '));
    } else {
      const serre = (t) => t.replace(/\s+/g, '').toLowerCase(), imprime = serre((await rest0('')).join('')), tous = prop(liste(ENV_E2E.BASE, ''));
      const absents = tous.filter((l) => { const c = l.split('|'); return !imprime.includes(serre(c[1].split(' ')[0])) || (c[3].trim() && !imprime.includes(serre(c[3]).slice(0, 8))); });
      ok('PDF sans recherche = base : chaque grossiste, son nom et son téléphone (JSP branchée sur une autre base)', tous.length > 5 && absents.length === 0, tous.length + ' grossistes, absents ' + absents.length + ' ' + absents.slice(0, 3).map((l) => l.split('|')[1]).join(' ; '));
      const fautes = []; let essais = 0;
      for (const r of 'ABCDEFGHIJKLMNOPQRSTUVWXYZ'.split('')) {
        const c = liste(ENV_E2E.BASE, r); if (essais >= 8 || !c.length) { continue; }
        const y = serre((await rest0(r)).join('')); essais++;
        const intrus = tous.filter((l) => !c.includes(l) && l.split('|')[3].trim().length > 7 && !c.some((d) => d.split('|')[3] === l.split('|')[3]) && y.includes(serre(l.split('|')[3])));
        if (intrus.length || c.some((l) => !y.includes(serre(l.split('|')[1].split(' ')[0])))) { fautes.push(r + ' intrus ' + intrus.length); }
      }
      ok('PDF avec recherche = base : les grossistes cherchés, aucun autre', essais >= 3 && fautes.length === 0, essais + ' recherches ' + fautes.join(' | '));
    }
    const yM = await rest0(M);
    ok('PDF avec recherche = base : les deux grossistes d\'essai, et eux seuls', yM.filter((l) => l.includes(M)).length === 2, yM.filter((l) => l.includes(M)).join(' ; '));
    suivre = true;
    const t0 = Date.now(), attente = p.context().waitForEvent('response', { predicate: (r) => /grossistes\/pdf|liste_grossiste_.*\.pdf/.test(r.url()), timeout: 60000 }).catch(() => null);
    await p.click('#P_BT_PRINT');
    const rp = await attente; const ms = Date.now() - t0;
    ok('Bouton Imprimer : PDF rendu avec la recherche de l\'écran, sous ' + PLAFOND_PDF_MS / 1000 + ' s', rp && rp.status() === 200 && ms < PLAFOND_PDF_MS && rp.url().includes('search_value=' + M), ms + ' ms ' + (rp ? rp.url().slice(-60) : ''));
    for (const g of p.context().pages()) { if (g !== p) { await g.close(); } }

    /* 5. suppression par l'ecran (colonne masquee affichee pour l'essai) */
    const idSup = await p.evaluate((id) => { const g = Ext.ComponentQuery.query('grossistemanager')[0], col = g.headerCt.getGridColumns().find((c) => c.xtype === 'actioncolumn' && c.items && c.items[0] && c.items[0].handler === g.onRemoveClick);
      if (!col) { return null; } col.show(); g.getStore().each((r) => { r.set('BTNDELETE', true); }); g.getView().refresh();
      const i = g.getView().getNode(g.getStore().findExact('lg_GROSSISTE_ID', id)).querySelector('.x-grid-cell-' + col.id + ' .x-action-col-icon'); i.id = 'e2e-supprimer'; return i.id; }, E);
    if (!idSup) { throw new Error('Icône de suppression introuvable'); }
    await p.waitForTimeout(400);
    const sup = p.waitForResponse((r) => /grossistes\/delete|mode=delete/.test(r.url()), { timeout: 20000 }); sup.catch(() => {});
    /* premier clic : l'icone demande « Confirmer ? » ; second clic au meme endroit : suppression */
    await p.locator('#' + idSup).scrollIntoViewIfNeeded(); const bs = await p.locator('#' + idSup).boundingBox();
    await p.mouse.click(bs.x + bs.width / 2, bs.y + bs.height / 2); await p.waitForTimeout(700);
    ok('Suppression : un seul clic ne supprime rien', !!ident(M + 'E'));
    await p.mouse.click(bs.x + bs.width / 2, bs.y + bs.height / 2);
    const suE = Function('return ' + (await (await sup).text()).trim())();
    await p.locator('.x-message-box .x-btn:visible').filter({ hasText: 'OK' }).first().click({ timeout: 15000 });
    ok('Aucune JSP appelée par l\'écran (création, modification, impression, suppression)', jsp.length === 0, [...new Set(jsp)].join(', '));
    suivre = false;
    const suJ = await appel(W + 'grossiste/ws_transaction.jsp?mode=delete', { lg_GROSSISTE_ID: J });
    ok('Suppression : même message, grossistes retirés de la base', suE.success === '1' && suE.success === suJ.success && suE.errors === suJ.errors && !ident(M + 'E') && !ident(M + 'J'), JSON.stringify([suE, suJ]));
    const inJ = await appel(W + 'grossiste/ws_transaction.jsp?mode=delete', { lg_GROSSISTE_ID: M }), inR = await appel(A + 'grossistes/delete', { lg_GROSSISTE_ID: M });
    ok('Suppression d\'un inconnu : même refus, même message', inR.success === '0' && inJ.success === inR.success && inJ.errors === inR.errors, JSON.stringify([inJ, inR]));
    /* grossiste d'essai rattache a un article d'essai : jamais un vrai grossiste */
    await appel(A + 'grossistes/create', corps(M + 'U', M + ' UTILISE', S, v1[0], '2'));
    const pris = ident(M + 'U'), art = F.creer('A', { rayon: 1 });
    q(`UPDATE t_famille_grossiste SET lg_GROSSISTE_ID = '${pris}' WHERE lg_FAMILLE_ID = '${art.id}' LIMIT 1`);
    ok('Jeu d\'essai : un grossiste d\'essai utilisé', pris && Number(q(`SELECT COUNT(*) FROM t_famille_grossiste WHERE lg_GROSSISTE_ID = '${pris}'`)) > 0);
    const prJ = await appel(W + 'grossiste/ws_transaction.jsp?mode=delete', { lg_GROSSISTE_ID: pris }), prR = await appel(A + 'grossistes/delete', { lg_GROSSISTE_ID: pris });
    ok('Suppression d\'un grossiste déjà utilisé : même refus, il reste en base', prR.success === '0' && prJ.success === prR.success && prJ.errors === prR.errors && q(`SELECT COUNT(*) FROM t_grossiste WHERE lg_GROSSISTE_ID = '${pris}'`) === '1', JSON.stringify([prJ, prR]));
    ok('Aucune erreur JavaScript', err.length === 0, err.join(' | '));
  } catch (e) { ok('Parcours sans exception', false, e.stack || e.message); } finally {
    await b.close();
    F.retirer();
    q(`DELETE FROM t_grossiste WHERE str_CODE IN ('${M}E', '${M}J', '${M}U')`);
    ok('Bilan : article d\'essai retiré', F.restes() === '0', F.restes());
    ok('Bilan : autant de grossistes qu\'avant', q('SELECT COUNT(*) FROM t_grossiste') === total);
    const n = res.filter((r) => r.c).length; console.log(n + '/' + res.length + (n === res.length ? ' OK' : ' ECHEC')); process.exit(n === res.length ? 0 : 1);
  }
})();
