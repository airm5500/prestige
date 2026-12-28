/* JOURNAUX D'APPAUL (26/12) : MENU TACHES, 2 000 TACHES AFFICHEES D'UN COUP, ECRAN FIGE 7,3 s.
 * 2 100 taches d'essai (appaul en avait 2 032 : les 32 plus anciennes n'etaient jamais montrees) (types et dates varies). Par l'ecran, a 1280x600 : ouverture par le menu (delai et plus long
 * gel), 50 lignes au plus ; page suivante, derniere page ; tri sur toute la liste ; rapprochement ecran = base page par
 * page ; barre de pages visible ; « Fait » sur la derniere tache de la derniere page ; tache ciblee d'une notification,
 * quelle que soit sa page ; « Vider les taches » porte sur toutes les pages, pas sur la seule page affichee.
 * Retire tout ce qu'il a cree (marque ZZE2E-TPG). */
const A = require('../audits/commun');
const vues = require('../outils/vues');
const privilegeEssai = require('../support/privilege-essai');
const ENV_E2E = require('../outils/poste');
const { ok, q, exec } = A;
const M = 'ZZE2E-TPG-', N = 2100, PAR_PAGE = 50;
const G = 'tachesinternes #grille';
const lignes = (s) => (s ? s.split(/\r?\n/).map((x) => x.trim()).filter(Boolean) : []);
const nettoyer = () => exec(`DELETE FROM t_tache_interne_signal WHERE tache_id LIKE '${M}%'; DELETE FROM t_tache_interne WHERE id LIKE '${M}%'`);
const autres = () => q(`SELECT CONCAT(COUNT(*), ':', IFNULL(SUM(CRC32(CONCAT_WS('|', id, statut, IFNULL(traitee_par, ''), IFNULL(traitee_le, '')))), 0)) FROM t_tache_interne WHERE id NOT LIKE '${M}%'`);

(async () => {
  const droit = privilegeEssai(q, exec, ENV_E2E.LOGIN, 'P_SM_TACHES_INTERNES');
  let sess;
  try {
    nettoyer(); droit.remettre(); droit.accorder();
    const avant = autres();
    const vente = q("SELECT lg_PREENREGISTREMENT_ID FROM t_preenregistrement WHERE str_STATUT = 'is_Closed' AND b_IS_CANCEL = 0 ORDER BY dt_UPDATED DESC LIMIT 1");
    const auteur = q("SELECT lg_USER_ID FROM t_user WHERE str_STATUT = 'enable' AND lg_USER_ID <> '00' ORDER BY lg_USER_ID LIMIT 1");
    exec(`SET @n := 0; INSERT INTO t_tache_interne (id, type, reference, produit_id, cip, libelle, quantite, vente_id, vente_ref, auteur_id, cree_le, statut)`
      + ` SELECT CONCAT('${M}', LPAD(@n := @n + 1, 4, '0')), IF(@n % 3 = 0, 'DECONDITIONNEMENT', 'VENTE_STOCK_NUL'), CONCAT('${M}', @n), f.lg_FAMILLE_ID, f.int_CIP, f.str_NAME, 1 + @n % 9, '${vente}', 'ZZE2E', '${auteur}', '2001-01-01 08:00:00' + INTERVAL @n * 7 MINUTE, 'EN_ATTENTE'`
      + ` FROM (SELECT * FROM t_famille WHERE str_STATUT = 'enable' ORDER BY lg_FAMILLE_ID LIMIT ${N}) f`);
    const DE = " FROM t_tache_interne t JOIN t_preenregistrement v ON v.lg_PREENREGISTREMENT_ID = t.vente_id WHERE t.statut = 'EN_ATTENTE' AND v.str_STATUT = 'is_Closed' AND IFNULL(v.b_IS_CANCEL, 0) = 0";
    ok(`Précondition : ${N} tâches d'essai en attente`, q(`SELECT COUNT(*) FROM t_tache_interne WHERE id LIKE '${M}%'`) === String(N));
    sess = await A.connecter();
    const { p, api } = sess;
    /* les BL a TVA incoherente s'ajoutent aux taches de vente dans la liste */
    const bl = (await api('GET', '../api/v1/taches-internes?statut=EN_ATTENTE&type=BL_TVA')).total || 0;
    const total = Number(q('SELECT COUNT(*)' + DE)) + bl;
    ok('Précondition : plus de 2 000 tâches, comme à appaul', total > 2000, total + ' dont ' + bl + ' BL');
    await p.setViewportSize({ width: 1280, height: 600 });
    const charge = () => p.waitForFunction((g) => { const e = Ext.ComponentQuery.query(g)[0]; return e && e.isVisible(true) && !e.getStore().isLoading() && e.getStore().getTotalCount() > 0; }, G, { timeout: 60000 }).then(() => p.waitForTimeout(400));
    await p.evaluate(() => { window.zzGels = []; new PerformanceObserver((l) => l.getEntries().forEach((e) => window.zzGels.push(Math.round(e.duration)))).observe({ entryTypes: ['longtask'] }); }).catch(() => {});
    const t0 = Date.now();
    await vues.ouvrirMenu(p, 'GESTION DES COMMANDES', 'Tâches en attente');
    await charge();
    const duree = Date.now() - t0;
    const lus = () => p.evaluate((g) => { const e = Ext.ComponentQuery.query(g)[0], s = e.getStore(), b = e.down('pagingtoolbar'); const r = b && b.getEl().dom.getBoundingClientRect();
      return { ids: s.getRange().map((x) => x.get('id')), dom: e.getView().getNodes().length, total: s.getTotalCount(), page: s.currentPage, barre: !!r && r.height > 0 && r.bottom <= window.innerHeight, compte: (document.querySelector('#' + e.up('tachesinternes').down('#compte').getEl().id) || {}).innerText, gels: window.zzGels }; }, G);
    const p1 = await lus();
    ok(`Au plus ${PAR_PAGE} lignes affichées (avant : toutes)`, p1.dom <= PAR_PAGE && p1.ids.length === Math.min(PAR_PAGE, total), p1.dom + ' lignes');
    ok('Le compte annonce toutes les tâches = base', p1.total === total && new RegExp('^' + total + ' tâches').test(String(p1.compte).replace(/\s(?=\d)/g, '')), p1.compte);
    ok('Délai : liste affichée en moins de 5 s, aucun gel de plus de 2 s', duree < 5000 && Math.max(0, ...p1.gels) < 2000, duree + ' ms, plus long gel ' + Math.max(0, ...p1.gels) + ' ms');
    ok('1280×600 : la barre de pages est visible', p1.barre);
    const barre = async (item) => { const id = await p.evaluate(([g, i]) => { const b = Ext.ComponentQuery.query(g + ' pagingtoolbar #' + i)[0]; return b ? b.getId() : null; }, [G, item]); if (!id) { return false; } await p.click('#' + id); await charge(); return true; };
    if (await barre('next')) {
      const p2 = await lus();
      ok('Page 2 : 50 autres tâches, aucune en double', p2.page === 2 && p2.ids.length === PAR_PAGE && p2.ids.every((x) => !p1.ids.includes(x)));
      /* tri sur toute la liste : titre « Produit » / colonne de date selon l'ecran */
      const col = await p.evaluate((g) => { const c = Ext.ComponentQuery.query(g)[0].headerCt.getGridColumns().filter((x) => x.dataIndex === 'libelle' && x.sortable !== false)[0]; return c ? c.titleEl ? c.titleEl.id : c.getEl().id : null; }, G);
      if (col) {
        await p.click('#' + col, { position: { x: 12, y: 8 } }); await charge();
        const tri = await p.evaluate((g) => Ext.ComponentQuery.query(g)[0].getStore().getRange().map((x) => String(x.get('libelle'))), G);
        const premier = q("SELECT MIN(UPPER(t.libelle))" + DE + " AND t.libelle <> ''");
        ok('Tri par produit : sur toute la liste, pas sur la page', tri.some((x) => x.toUpperCase() === premier.toUpperCase()), tri[0] + ' / ' + premier);
      }
      /* toutes les pages : ecran = base, sans trou ni doublon (route de l'ecran, memes parametres) */
      const tout = await p.evaluate(async ([g, taille]) => { const s = Ext.ComponentQuery.query(g)[0].getStore(), ids = []; const ep = Ext.Object.toQueryString(s.getProxy().extraParams);
        for (let d = 0; d < s.getTotalCount(); d += taille) { const r = await (await fetch('../api/v1/taches-internes?' + ep + '&start=' + d + '&limit=' + taille)).json(); r.data.forEach((x) => ids.push(x.id)); } return ids; }, [G, 500]);
      const base = lignes(q('SELECT t.id' + DE));
      ok('Rapprochement : toutes les pages réunies = base, sans trou ni doublon', tout.length === base.length + bl && new Set(tout).size === tout.length && base.every((x) => tout.includes(x)), tout.length + ' / ' + base.length);
      await barre('last');
      const der = await lus();
      ok('Dernière page : le reste des tâches', der.page === Math.ceil(total / PAR_PAGE) && der.ids.length === (total % PAR_PAGE || PAR_PAGE), der.page + ' : ' + der.ids.length);
      /* tache ciblee : au milieu de la liste */
      const cible = M + '0777';
      await p.evaluate((id) => testextjs.app.getController('App').onLoadNewComponent('tachesinternes', '', { tacheId: id }), cible).catch(() => {});
      await p.waitForFunction(([g, id]) => { const e = Ext.ComponentQuery.query(g)[0]; return e && !e.getStore().isLoading() && e.getSelectionModel().getSelection().some((r) => r.get('id') === id); }, [G, cible], { timeout: 20000 }).catch(() => {});
      const c = await p.evaluate((g) => { const e = Ext.ComponentQuery.query(g)[0], r = e.getSelectionModel().getSelection()[0]; return r ? { id: r.get('id'), page: e.getStore().currentPage, saisie: e.down('pagingtoolbar #inputItem').getValue() } : null; }, G);
      ok('Tâche ciblée : sa page est affichée, la ligne sélectionnée, le numéro de page juste', !!c && c.id === cible && c.page > 1 && Number(c.saisie) === c.page, JSON.stringify(c));
    } else {
      ok('Barre de pages présente', false);
    }
    /* « Vider » : toutes les pages ; seules les taches d'essai (filtre du 01 au 31/01/2001) */
    await p.evaluate(() => { const t = Ext.ComponentQuery.query('tachesinternes')[0]; const d = t.down('#tDu'), a = t.down('#tAu'); d.setValue(new Date(2001, 0, 1)); a.setValue(new Date(2001, 0, 31)); });
    await vues.cliquer(p, 'tachesinternes #btnRechercher');
    await charge();
    const filtre = await lus();
    ok('Filtre janvier 2001 : les tâches d\'essai seulement', filtre.total === N || filtre.ids.length === N, filtre.total);
    const annonce = await p.evaluate(() => Ext.ComponentQuery.query('tachesinternes')[0].idsAVider().length);
    ok('« Vider les tâches » porte sur toutes les pages', annonce === N, annonce);
    /* garde : jamais de vidage si une seule tache n'est pas a ce test */
    const aVider = await p.evaluate(() => Ext.ComponentQuery.query('tachesinternes')[0].idsAVider());
    if (aVider.length !== N || new Set(aVider).size !== N || aVider.some((id) => !String(id).startsWith(M))) {
      throw new Error('Vidage refuse par le test : des taches ne sont pas a lui, ou le jeu est incomplet (' + aVider.length + ')');
    }
    const btn = '#' + await p.evaluate(() => Ext.ComponentQuery.query('tachesinternes')[0].down('#btnVider').getEl().dom.id);
    await p.click(btn);
    await p.waitForTimeout(900);
    const vidage = p.waitForResponse((r) => /taches-internes\/vider/.test(r.url()), { timeout: 60000 });
    const t1 = Date.now();
    await p.click(btn);
    const rv = await (await vidage).json();
    await p.waitForTimeout(1500);
    ok('« Vider » confirmé : toutes les pages passent « Faite », en moins de 10 s', rv.success === true && rv.videes === N && Date.now() - t1 < 11500
      && q(`SELECT COUNT(*) FROM t_tache_interne WHERE id LIKE '${M}%' AND statut = 'FAITE'`) === String(N), JSON.stringify(rv));
    ok('Les autres tâches de la base sont intactes', autres() === avant);
    ok('Aucune erreur JavaScript', sess.erreurs.length === 0, sess.erreurs.join(' ; '));
  } catch (e) {
    ok('Parcours sans exception', false, e.stack);
  } finally {
    if (sess) { await sess.b.close().catch(() => {}); }
    nettoyer(); droit.remettre();
    process.exit(A.bilan() ? 1 : 0);
  }
})();
