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
const ligne = (code) => q(`SELECT CONCAT_WS('¦', ${COLS.map((c) => `CONCAT('${c}=', IFNULL(${c}, 'NULL'))`).join(',')}) FROM t_grossiste WHERE str_CODE = '${code}'`);
const ident = (code) => q(`SELECT lg_GROSSISTE_ID FROM t_grossiste WHERE str_CODE = '${code}'`);

(async () => {
  const total = q('SELECT COUNT(*) FROM t_grossiste');
  const b = await ENV_E2E.lancer(chromium);
  try {
    const p = await (await b.newContext({ viewport: { width: 1280, height: 600 } })).newPage();
    const err = [], jsp = []; let suivre = true;
    p.on('pageerror', (e) => err.push(e.message));
    p.context().on('request', (r) => { if (suivre && /\/webservices\/.*\.jsp/.test(r.url())) { jsp.push(r.url().replace(/^.*webservices\//, '').replace(/\?.*$/, '')); } });
    const appel = (url, corps) => p.evaluate(async ([u, c]) => { const r = await fetch(u, c ? { method: 'POST', headers: { 'Content-Type': 'application/x-www-form-urlencoded; charset=UTF-8' }, body: new URLSearchParams(c).toString() } : {}); return Ext.JSON.decode((await r.text()).trim()); }, [url, corps || null]);
    await V.connexion(p, ENV_E2E.LOGIN, 'e2etest');
    await V.ouvrirEcran(p, 'PARAMETRAGES', 'Gerer Grossistes', 'grossistemanager');
    await p.waitForFunction(() => { const g = Ext.getCmp('grossistemanagerID'); return g && !g.getStore().isLoading() && g.getStore().getCount() > 0; }, null, { timeout: 60000 });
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
    const S = { str_LIBELLE: M + ' ECRAN', str_DESCRIPTION: M + ' DESCRIPTION', str_ADRESSE_RUE_1: 'RUE UN', str_ADRESSE_RUE_2: 'RUE DEUX', str_CODE_POSTAL: '01 BP 7', str_BUREAU_DISTRIBUTEUR: 'BUREAU 3', str_MOBILE: '0102030405', str_TELEPHONE: '2720212223', int_DELAI_REGLEMENT_AUTORISE: '30', dbl_CHIFFRE_DAFFAIRE: '125000', int_DELAI_REAPPROVISIONNEMENT: '3', int_COEF_SECURITY: '2', int_DATE_BUTOIR_ARTICLE: '20' };
    await p.locator('#grossistemanagerID .x-btn').filter({ hasText: 'Créer' }).first().click();
    await p.waitForFunction(() => Ext.getCmp('str_CODE') && Ext.getCmp('str_CODE').rendered, null, { timeout: 20000 });
    const remplir = async (code, o, ville, type) => {
      await saisir('str_CODE', code);
      for (const k of Object.keys(o)) { await saisir(k, o[k]); }
      const n = [await choisir('lg_TYPE_REGLEMENT_ID', type), await choisir('lg_VILLE_ID', ville)];
      return n;
    };
    const lus = await remplir(M + 'E', S, v1[1], 'Cheques');
    ok('Listes de l\'écran complètes : types de règlement et villes', lus[0] === nTypes && lus[1] === villes.length, lus.join('/') + ' attendu ' + nTypes + '/' + villes.length);
    const autres = await p.evaluate(() => { const o = {}; ['groupeId', 'idrepartiteur', 'str_URL_PHARMAML', 'str_CODE_RECEPTEUR_PHARMA', 'str_ID_RECEPTEUR_PHARMA', 'str_OFFICINE_ID'].forEach((i) => { const v = Ext.getCmp(i).getValue(); o[i] = v === null || v === undefined ? '' : String(v); }); return o; });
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
    ok('Création : mêmes colonnes en base (' + COLS.length + ')', E && ligne(M + 'E') === ligne(M + 'J'), ligne(M + 'E') === ligne(M + 'J') ? '' : ligne(M + 'E') + ' // ' + ligne(M + 'J'));
    ok('Création : les valeurs saisies sont bien en base', ligne(M + 'E').includes('str_TELEPHONE=2720212223') && ligne(M + 'E').includes('lg_VILLE_ID=' + v1[0] + '¦') && ligne(M + 'E').includes('lg_TYPE_REGLEMENT_ID=2¦'));
    const dE = await appel(A + 'grossistes/create', corps(M + 'E', 'DOUBLE', S, v1[0], '2')), dJ = await appel(W + 'grossiste/ws_transaction.jsp?mode=create', corps(M + 'E', 'DOUBLE', S, v1[0], '2'));
    ok('Code déjà pris : même refus, même message, rien de créé', dE.success === '0' && dE.success === dJ.success && dE.errors === dJ.errors && q(`SELECT COUNT(*) FROM t_grossiste WHERE str_CODE = '${M}E'`) === '1', JSON.stringify([dE, dJ]));
    suivre = true;

    /* 2. modification par l'ecran */
    await p.locator('#' + await p.evaluate(() => Ext.getCmp('rechecher').inputEl.id)).fill(M);
    await p.locator('#grossistemanagerID .x-btn').filter({ hasText: 'rechercher' }).first().click();
    await p.waitForFunction(() => { const s = Ext.getCmp('grossistemanagerID').getStore(); return !s.isLoading() && s.getCount() === 2; }, null, { timeout: 20000 });
    await p.waitForTimeout(500);
    const icone = async (id, re) => (await p.evaluateHandle(([i, t]) => { const g = Ext.getCmp('grossistemanagerID'), r = g.getStore().findExact('lg_GROSSISTE_ID', i);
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
    ok('Modification : mêmes colonnes en base', ligne(M + 'E') === ligne(M + 'J') && ligne(M + 'E').includes('lg_VILLE_ID=' + v2[0] + '¦'), ligne(M + 'E') === ligne(M + 'J') ? '' : ligne(M + 'E') + ' // ' + ligne(M + 'J'));

    /* 3. listes : ancien = nouveau, filtres vides puis chacun seul */
    const tout = async (url, cle) => { const l = []; for (let s = 0; s < 400; s += 20) { const o = await appel(url + (url.includes('?') ? '&' : '?') + 'start=' + s + '&limit=20'); if (s && s >= Number(o.total)) { break; } l.push(...o.results); if (l.length >= Number(o.total)) { break; } } return l.map((x) => cle.map((c) => x[c] === undefined || x[c] === null ? '' : x[c]).join('¦')).sort(); };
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
      const f = path.join(ENV_E2E.TMP, 'e2e-grossistes-' + M + '.pdf'); fs.writeFileSync(f, Buffer.from(o.b64, 'base64'));
      try { return execFileSync('pdftotext', ['-layout', f, '-'], { encoding: 'utf8' }).split(/\r?\n/).map((l) => l.replace(/\s+/g, ' ').trim()).filter((l) => l && !/\d{1,2}:\d{2}/.test(l)); } finally { fs.unlinkSync(f); } };
    for (const [n, r] of [['sans recherche', ''], ['avec recherche', M]]) {
      const x = await texte(W + 'grossiste/ws_generate_pdf.jsp?search_value=' + r), y = await texte(A + 'grossistes/pdf?search_value=' + r);
      ok('PDF ' + n + ' : mêmes lignes', x.length > 5 && x.join('\n') === y.join('\n'), x.length + ' / ' + y.length + ' ' + x.filter((l) => !y.includes(l)).concat(y.filter((l) => !x.includes(l))).slice(0, 4).join(' ; '));
      if (r) { ok('PDF avec recherche = base : les deux grossistes d\'essai, et eux seuls', y.filter((l) => l.includes(M)).length === 2, y.filter((l) => l.includes(M)).join(' ; ')); }
    }
    suivre = true;
    const t0 = Date.now(), attente = p.context().waitForEvent('response', { predicate: (r) => /grossistes\/pdf|liste_grossiste_.*\.pdf/.test(r.url()), timeout: 60000 }).catch(() => null);
    await p.click('#P_BT_PRINT');
    const rp = await attente; const ms = Date.now() - t0;
    ok('Bouton Imprimer : PDF rendu avec la recherche de l\'écran, sous ' + PLAFOND_PDF_MS / 1000 + ' s', rp && rp.status() === 200 && ms < PLAFOND_PDF_MS && rp.url().includes('search_value=' + M), ms + ' ms ' + (rp ? rp.url().slice(-60) : ''));
    for (const g of p.context().pages()) { if (g !== p) { await g.close(); } }

    /* 5. suppression par l'ecran (colonne masquee affichee pour l'essai) */
    await p.evaluate(() => { const g = Ext.getCmp('grossistemanagerID'); g.headerCt.getGridColumns().filter((c) => c.xtype === 'actioncolumn' && c.isHidden() && c.items && JSON.stringify((c.initialConfig.items || []).map((i) => i.tooltip)).includes('Supprimer')).forEach((c) => c.show()); g.getStore().each((r) => r.set('BTNDELETE', true)); g.getView().refresh(); });
    await p.waitForTimeout(400);
    const sup = p.waitForResponse((r) => /grossistes\/delete|mode=delete/.test(r.url()), { timeout: 20000 });
    await (await icone(E, 'supprimer')).click(); await p.waitForTimeout(500);
    const oui = p.locator('.x-btn:visible, button:visible, a:visible').filter({ hasText: /^\s*(Oui|Confirmer|Supprimer)\s*$/ }).first();
    if (await oui.count()) { await oui.click(); } else { await (await icone(E, 'supprimer|confirmer')).click(); }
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
    q(`UPDATE t_famille_grossiste SET lg_GROSSISTE_ID = '${pris}' WHERE lg_FAMILLE_ID = '${art.id}'`);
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
