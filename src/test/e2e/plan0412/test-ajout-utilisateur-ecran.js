/* PLAN DU 04/12, POINT 7 : fenetre « Ajouter Utilisateur » (et « Modification Utilisateur », meme fenetre) dont les
 * listes « Profil » et « Lieu de travail » passent par l'API REST.
 * Ecran complet joue comme l'utilisateur (compte e2e, administrateur), aux trois tailles d'ecran :
 *   - aucune requete vers webservices/sm_user/role/ws_data.jsp ni webservices/configmanagement/emplacement/ws_data.jsp ;
 *     les listes lisent api/v1/utilisateurs/profils et lieux-travail ;
 *   - rapprochement ecran / base : libelles des deux listes deroulantes = profils et lieux attendus en base, meme ordre ;
 *   - ergonomie : fenetre dans l'ecran, « Enregistrer » et « Annuler » visibles et non recouverts (ils recoivent le clic) ;
 *   - a 1280 x 600 : creation reelle d'un utilisateur ZZE2E (profil « Vendeur », lieu ZZE2E choisis a la souris),
 *     relu en base (nom, prenom, login, statut, lieu, profil, mot de passe hache) ; bilan avant / apres : exactement un
 *     utilisateur et un lien de profil de plus, rien d'autre ; puis « Modifier » : profil change en « Caissiere » par la
 *     liste, relu en base (un seul lien de profil) ;
 *   - utilisateur, liens et lieu d'essai retires a la fin, bilan identique au depart.
 */
const { chromium } = require('playwright-core');
const ENV_E2E = require('../outils/poste');
const { execFileSync } = require('child_process');
const { connexion, ouvrirMenu } = require('../outils/vues');

const res = [];
function ok(n, c, d) { res.push({ n, c: !!c }); console.log((c ? 'PASS' : 'FAIL') + '  ' + n + (d !== undefined ? '  [' + String(d).slice(0, 400) + ']' : '')); }
const q = (s) => execFileSync('mariadb', [...ENV_E2E.MARIADB, '--raw', '--default-character-set=utf8mb4', ENV_E2E.BASE, '-sN'], { input: s, encoding: 'utf8' }).replace(/\r/g, '').trim();
const TAILLES = [[1280, 600], [1366, 768], [1920, 1080]];
const LIEU = 'ZZE2E-P0412-LIEU', LOGIN = 'zze2e-creation-0412', MDP = 'Zze2e-0412!';
const TABLES = ['t_user', 't_role_user', 't_role', 't_emplacement', 't_preference_utilisateur'];
const bilan = () => JSON.parse(q('SELECT JSON_OBJECT(' + TABLES.map((t) => `'${t}', (SELECT COUNT(*) FROM ${t})`).join(', ') + ')'));
const nettoyer = () => q(`DELETE ru FROM t_role_user ru JOIN t_user u ON u.lg_USER_ID = ru.lg_USER_ID WHERE u.str_LOGIN = '${LOGIN}';
  DELETE FROM t_user WHERE str_LOGIN = '${LOGIN}'; DELETE FROM t_emplacement WHERE lg_EMPLACEMENT_ID = '${LIEU}';`);

(async () => {
  nettoyer();
  const depart = bilan();
  const compte = q("SELECT lg_COMPTE_CLIENT_ID FROM t_emplacement WHERE lg_EMPLACEMENT_ID = '1'");
  q(`INSERT INTO t_emplacement (lg_EMPLACEMENT_ID, lg_COMPTE_CLIENT_ID, str_NAME, str_DESCRIPTION, str_LOCALITE, dt_CREATED, dt_UPDATED, str_STATUT, lg_TYPEDEPOT_ID, bool_SAME_LOCATION)
      VALUES ('${LIEU}', '${compte}', 'ZZE2E Lieu creation', 'ZZE2E lieu de travail', 'Abidjan', NOW(), NOW(), 'enable', '2', 0)`);
  const VENDEUR = q("SELECT lg_ROLE_ID FROM t_role WHERE str_NAME = 'Vendeur' AND str_STATUT = 'enable' LIMIT 1");
  const CAISSIERE = q("SELECT lg_ROLE_ID FROM t_role WHERE str_NAME = 'Caissiere' AND str_STATUT = 'enable' LIMIT 1");
  /* attendu en base pour l'administrateur : profils actifs par designation sauf super administrateur */
  const SA = q(`SELECT GROUP_CONCAT(DISTINCT CONCAT('''', rp.lg_ROLE_ID, '''')) FROM t_role_privelege rp JOIN t_privilege p ON p.lg_PRIVELEGE_ID = rp.lg_PRIVILEGE_ID
      WHERE p.str_STATUT = 'enable' AND p.str_NAME = 'P_PROFIL_SUPER_ADMIN'`) || "'-'";
  const profilsBase = q(`SELECT str_NAME FROM t_role WHERE str_STATUT = 'enable' AND lg_ROLE_ID NOT IN (${SA}) ORDER BY str_DESIGNATION LIMIT 20`).split('\n').filter(Boolean);
  const lieuxBase = q(`SELECT t.str_NAME FROM t_emplacement t WHERE (t.str_DESCRIPTION LIKE '%' OR t.str_FIRST_NAME LIKE '%' OR t.str_LOCALITE LIKE '%' OR t.str_LAST_NAME LIKE '%')
      AND t.lg_EMPLACEMENT_ID <> '1' AND t.str_STATUT = 'enable' AND t.lg_TYPEDEPOT_ID = '2' ORDER BY t.str_NAME LIMIT 20`).split('\n').filter(Boolean);
  ok('Précondition : profils Vendeur et Caissière, lieu ZZE2E en base', !!VENDEUR && !!CAISSIERE && lieuxBase.includes('ZZE2E Lieu creation'), lieuxBase.join(','));

  const b = await ENV_E2E.lancer(chromium);
  try {
    for (const [L, H] of TAILLES) {
      const nom = L + '×' + H, creer = L === 1280;
      const p = await (await b.newContext({ viewport: { width: L, height: H } })).newPage();
      const err = [], jsp = [], rest = [];
      p.on('pageerror', (e) => err.push(String(e.message)));
      p.on('request', (r) => { const u = r.url();
        if (/sm_user\/role\/ws_data\.jsp|configmanagement\/emplacement\/ws_data\.jsp/.test(u)) { jsp.push(u.replace(/^.*webservices/, '')); }
        if (/api\/v1\/utilisateurs\/(profils|lieux-travail)/.test(u)) { rest.push(u.replace(/^.*api\/v1\/utilisateurs\//, '')); } });
      await connexion(p, ENV_E2E.LOGIN, 'e2etest');
      await ouvrirMenu(p, 'GESTION DES UTILISATEURS', 'Utilisateurs');
      await p.waitForFunction(() => { const g = Ext.ComponentQuery.query('usermanager gridpanel')[0] || Ext.ComponentQuery.query('usermanager')[0];
        return g && g.getStore && g.getStore().getCount() > 0; }, null, { timeout: 60000 });
      const bouton = async (texte) => { await p.evaluate((t) => { Ext.ComponentQuery.query('button').filter((x) => x.isVisible(true) && (x.text || '').replace(/&[a-z]+;/g, '') === t)
        .pop().getEl().dom.setAttribute('data-e2e', 'bouton'); }, texte); await p.click('[data-e2e=bouton]'); await p.evaluate(() => { const e = document.querySelector('[data-e2e=bouton]'); if (e) { e.removeAttribute('data-e2e'); } }); };
      await bouton('Creer');
      await p.waitForFunction(() => Ext.ComponentQuery.query('window').some((w) => w.isVisible() && /^Ajouter Utilisateur/.test(w.title || '')), null, { timeout: 30000 });
      /* liste deroulante ouverte par sa fleche, libelles lus comme l'utilisateur les voit */
      const ouvrirListe = async (id) => {
        const attente = p.waitForResponse((r) => /api\/v1\/utilisateurs\/(profils|lieux-travail)|ws_data\.jsp/.test(r.url()), { timeout: 20000 }).catch(() => null);
        await p.click('#' + id + ' .x-form-trigger');
        await attente; await p.waitForTimeout(400);
        return p.evaluate((i) => { const c = Ext.getCmp(i), pk = c.getPicker(); return pk.isVisible() ? Array.from(pk.getEl().dom.querySelectorAll('.x-boundlist-item')).map((x) => x.textContent.trim()) : null; }, id);
      };
      /* element de la liste ouverte (visible), clique a la souris ; marque retiree ensuite */
      const choisir = async (id, libelle) => {
        await p.evaluate(([i, l]) => { const it = Array.from(Ext.getCmp(i).getPicker().getEl().dom.querySelectorAll('.x-boundlist-item')).find((x) => x.textContent.trim() === l && x.offsetParent !== null);
          it.setAttribute('data-e2e', 'item'); it.scrollIntoView({ block: 'nearest' }); }, [id, libelle]);
        await p.locator('[data-e2e=item]').filter({ visible: true }).first().click();
        await p.evaluate(() => document.querySelectorAll('[data-e2e=item]').forEach((x) => x.removeAttribute('data-e2e')));
        const v = await p.evaluate((i) => Ext.getCmp(i).getRawValue(), id);
        if (v !== libelle) { throw new Error('Choix « ' + libelle + ' » non retenu dans ' + id + ' : ' + v); }
      };
      const lieux = await ouvrirListe('str_LIEU_TRAVAIL');
      ok(nom + ' : liste « Lieu de travail » = base, même ordre', JSON.stringify(lieux) === JSON.stringify(lieuxBase), JSON.stringify(lieux));
      if (creer) { await choisir('str_LIEU_TRAVAIL', 'ZZE2E Lieu creation'); } else { await p.keyboard.press('Escape'); }
      const profils = await ouvrirListe('lg_ROLE_ID');
      ok(nom + ' : liste « Profil » = base, même ordre (sans super administrateur)', JSON.stringify(profils) === JSON.stringify(profilsBase), JSON.stringify(profils));
      if (creer) { await choisir('lg_ROLE_ID', 'Vendeur'); } else { await p.keyboard.press('Escape'); }
      ok(nom + ' : listes lues par l\'API REST, aucune requête vers les ws_data.jsp', jsp.length === 0 && rest.some((u) => /^profils/.test(u)) && rest.some((u) => /^lieux-travail\?lg_TYPEDEPOT_ID=2/.test(u)),
        'JSP : ' + jsp.join(' ; ') + ' | REST : ' + rest.join(' ; '));
      /* ergonomie : liste refermee apres le choix, fenetre dans l'ecran, boutons du bas visibles et non recouverts */
      await p.waitForFunction(() => !Array.from(document.querySelectorAll('.x-boundlist')).some((l) => l.offsetParent !== null && getComputedStyle(l).visibility !== 'hidden'), null, { timeout: 5000 })
        .catch(() => ok(nom + ' : listes refermées après le choix', false));
      const ergo = await p.evaluate(() => { const w = Ext.ComponentQuery.query('window').find((x) => x.isVisible() && /^Ajouter Utilisateur/.test(x.title || '')), r = w.getEl().dom.getBoundingClientRect();
        const bt = w.query('button').filter((x) => x.isVisible(true)).map((x) => { const e = x.getEl().dom, rb = e.getBoundingClientRect(), h = document.elementFromPoint(rb.left + rb.width / 2, rb.top + rb.height / 2);
          return { t: x.text, recoit: !!h && e.contains(h), dessus: h ? h.tagName + '.' + String(h.className).slice(0, 60) : null, dedans: rb.bottom <= innerHeight && rb.right <= innerWidth }; });
        return { dansEcran: r.top >= 0 && r.left >= 0 && r.bottom <= innerHeight && r.right <= innerWidth, boutons: bt }; });
      ok(nom + ' : fenêtre entière dans l\'écran', ergo.dansEcran, JSON.stringify(ergo));
      ok(nom + ' : « Enregistrer » et « Annuler » visibles et non recouverts', ['Enregistrer', 'Annuler'].every((t) => ergo.boutons.some((x) => x.t === t && x.recoit && x.dedans)), JSON.stringify(ergo.boutons));

      if (creer) {
        const avant = bilan();
        await p.fill('#str_FIRST_NAME-inputEl', 'ZZE2E');
        await p.fill('#str_LAST_NAME-inputEl', 'Creation 0412');
        await p.fill('#str_LOGIN-inputEl', LOGIN);
        await p.fill('#str_PASSWORDnew-inputEl', MDP);
        await p.fill('#str_PASSWORDn-inputEl', MDP);
        const rep = p.waitForResponse((r) => /api\/v1\/utilisateurs\/create/.test(r.url()), { timeout: 30000 });
        await bouton('Enregistrer');
        const r = await (await rep).json().catch(() => ({}));
        await p.waitForTimeout(800);
        const u = q(`SELECT CONCAT_WS('|', u.str_FIRST_NAME, u.str_LAST_NAME, u.str_STATUT, u.lg_EMPLACEMENT_ID, u.str_PASSWORD = MD5('${MDP}'), (SELECT GROUP_CONCAT(ru.lg_ROLE_ID) FROM t_role_user ru WHERE ru.lg_USER_ID = u.lg_USER_ID))
            FROM t_user u WHERE u.str_LOGIN = '${LOGIN}'`);
        ok(nom + ' : utilisateur ZZE2E créé par l\'écran, relu en base (nom, prénom, statut, lieu, mot de passe, profil Vendeur)',
          r.success && u === `ZZE2E|Creation 0412|enable|${LIEU}|1|${VENDEUR}`, JSON.stringify(r) + ' / ' + u.replace(/\|[0-9a-f]{20,}/g, '|…'));
        const message = await p.evaluate(() => { const m = Ext.MessageBox; return m.isVisible() ? m.title : null; });
        ok(nom + ' : message « Confirmation » de la création', message === 'Confirmation', message);
        if (message) { await bouton('OK'); }
        const apres = bilan(), diff = {};
        TABLES.forEach((t) => { if (apres[t] !== avant[t]) { diff[t] = apres[t] - avant[t]; } });
        ok(nom + ' : bilan de la création : +1 utilisateur, +1 lien de profil, rien d\'autre', JSON.stringify(diff) === JSON.stringify({ t_user: 1, t_role_user: 1 }), JSON.stringify(diff));

        /* modification : meme fenetre, meme liste de profils en REST */
        await p.waitForFunction(() => !Ext.ComponentQuery.query('window').some((w) => w.isVisible() && /^Ajouter Utilisateur/.test(w.title || '')), null, { timeout: 10000 }).catch(() => {});
        await p.evaluate(() => { const g = (Ext.ComponentQuery.query('usermanager gridpanel')[0] || Ext.ComponentQuery.query('usermanager')[0]); g.getStore().load({ params: { search_value: 'ZZE2E' } }); });
        await p.waitForFunction(() => { const g = Ext.ComponentQuery.query('usermanager gridpanel')[0] || Ext.ComponentQuery.query('usermanager')[0]; return !g.getStore().isLoading() && g.getStore().getCount() > 0 && g.getStore().getAt(0).get('str_LOGIN') === 'zze2e-creation-0412'; }, null, { timeout: 30000 });
        await p.evaluate(() => { const g = Ext.ComponentQuery.query('usermanager gridpanel')[0] || Ext.ComponentQuery.query('usermanager')[0];
          const cols = g.headerCt.getVisibleGridColumns(), k = cols.findIndex((c) => c.xtype === 'actioncolumn' && c.items[0] && String(c.items[0].tooltip).indexOf('Modifier') === 0);
          g.getView().getNode(0).querySelectorAll('td')[k].querySelector('img').setAttribute('data-e2e', 'icone'); });
        rest.length = 0;
        await p.click('[data-e2e=icone]');
        await p.waitForFunction(() => Ext.ComponentQuery.query('window').some((w) => w.isVisible() && /^Modification Utilisateur/.test(w.title || '')), null, { timeout: 30000 });
        const profilsModif = await ouvrirListe('lg_ROLE_ID');
        ok(nom + ' : modification, liste « Profil » = base, lue par l\'API REST', JSON.stringify(profilsModif) === JSON.stringify(profilsBase) && rest.some((x) => /^profils/.test(x)) && jsp.length === 0,
          JSON.stringify(profilsModif) + ' | ' + rest.join(';'));
        await choisir('lg_ROLE_ID', 'Caissiere');
        const avantModif = bilan();
        const rep2 = p.waitForResponse((x) => /api\/v1\/utilisateurs\/update/.test(x.url()), { timeout: 30000 });
        await bouton('Enregistrer');
        const r2 = await (await rep2).json().catch(() => ({}));
        await p.waitForTimeout(800);
        if (await p.evaluate(() => Ext.MessageBox.isVisible())) { await bouton('OK'); }
        const roles = q(`SELECT GROUP_CONCAT(ru.lg_ROLE_ID) FROM t_role_user ru JOIN t_user u ON u.lg_USER_ID = ru.lg_USER_ID WHERE u.str_LOGIN = '${LOGIN}'`);
        const apresModif = bilan(), diff2 = {};
        TABLES.forEach((t) => { if (apresModif[t] !== avantModif[t]) { diff2[t] = apresModif[t] - avantModif[t]; } });
        ok(nom + ' : modification enregistrée, profil Caissière seul, aucun autre ajout', r2.success && roles === CAISSIERE && Object.keys(diff2).length === 0, JSON.stringify(r2) + ' / ' + JSON.stringify(diff2));
      } else {
        await bouton('Annuler');
      }
      ok(nom + ' : aucune erreur JavaScript', err.length === 0, err.join(' | '));
      await p.context().close();
    }
  } catch (e) {
    ok('Déroulement du test', false, e.stack || e);
  } finally {
    await b.close();
    nettoyer();
    const fin = bilan();
    ok('Données d\'essai retirées : bilan identique au départ', JSON.stringify(fin) === JSON.stringify(depart), JSON.stringify(depart) + ' -> ' + JSON.stringify(fin));
    const k = res.filter((x) => x.c).length;
    console.log('\n' + k + '/' + res.length + (k === res.length ? ' OK' : ' ECHEC'));
    process.exit(k === res.length ? 0 : 1);
  }
})();
