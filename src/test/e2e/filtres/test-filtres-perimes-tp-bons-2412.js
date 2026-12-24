/* AUDIT DU 24/12 : PERIMES SAISIS, TIERS PAYANTS, BONS PAR ORGANISME ; RECHERCHES RETRECIES AU PASSAGE EN REST.
 *
 * 1. Saisie des perimes : recherche « contient » (nom, CIP, lot) et par grossiste, seule et avec la periode ;
 * 2. Tiers payants actifs et desactives : recherche sur la colonne « Nom complet » affichee ;
 * 3. Liste des Bons par Organisme : recherche par le nom, le prenom, « nom prenom » et la reference de la vente ;
 *    liste, montant et nombre de bons.
 * Rapprochement ecran = base. Aucune donnee nominative affichee : seulement des nombres. Lecture seule.
 */
const { ok, q, lignes, nombre, sql, memes, ouvrir, prete, lire, recharger, chercher, jouer, section, finir, vues } = require('./jsp-rest-2412-commun');
const fr = (d) => d.split('-').reverse().join('/');

(async () => {
  await jouer(async (p) => {
    await section('1. Périmés saisis', async () => {
      const [du, au] = lignes("SELECT DATE(MIN(dt_CREATED)), DATE(MAX(dt_CREATED)) FROM t_warehouse WHERE str_STATUT = 'delete'")[0];
      const G = '#saisiGrid', R = /fichearticle\/saisieperimes/, CH = ['lgFAMILLEID'];
      await ouvrir(p, 'saisieperime', G);
      const attendu = (t, large) => { const v = sql(t); return nombre(`SELECT COUNT(*) FROM t_warehouse w JOIN t_famille f USING (lg_FAMILLE_ID) LEFT JOIN t_grossiste g ON g.lg_GROSSISTE_ID = f.lg_GROSSISTE_ID WHERE w.str_STATUT = 'delete'
        AND (DATE(w.dt_CREATED) BETWEEN '${du}' AND '${au}' OR DATE(w.dt_PEREMPTION) BETWEEN '${du}' AND '${au}') ${t ? `AND (f.int_CIP LIKE '${large ? '%' : ''}${v}%' OR f.str_NAME LIKE '${large ? '%' : ''}${v}%' OR w.int_NUM_LOT LIKE '${large ? '%' : ''}${v}%' ${large ? `OR g.str_LIBELLE LIKE '%${v}%'` : ''})` : ''}`); };
      await vues.saisir(p, '#dt_start', fr(du)); await vues.saisir(p, '#dt_end', fr(au)); await p.waitForTimeout(500); await prete(p, G);
      const milieu = q(`SELECT SUBSTRING(f.str_NAME, 4, 6) FROM t_warehouse w JOIN t_famille f USING (lg_FAMILLE_ID) WHERE w.str_STATUT = 'delete' AND f.str_NAME REGEXP '^[A-Z]{12}' LIMIT 1`);
      const nom = q(`SELECT LEFT(f.str_NAME, 6) FROM t_warehouse w JOIN t_famille f USING (lg_FAMILLE_ID) WHERE w.str_STATUT = 'delete' AND f.str_NAME REGEXP '^[A-Z]{12}' LIMIT 1`);
      const gros = q("SELECT g.str_LIBELLE FROM t_warehouse w JOIN t_famille f USING (lg_FAMILLE_ID) JOIN t_grossiste g ON g.lg_GROSSISTE_ID = f.lg_GROSSISTE_ID WHERE w.str_STATUT = 'delete' GROUP BY g.str_LIBELLE ORDER BY COUNT(*) DESC LIMIT 1");
      for (const [quoi, t] of [['sans texte', ''], ['début de nom', nom], ['milieu de nom', milieu], ['grossiste', gros]]) {
        const e = await recharger(p, R, G, async () => { await vues.cliquer(p, '#rechecher'); await p.keyboard.press('Control+A'); await p.keyboard.press('Delete'); if (t) { await p.keyboard.type(t, { delay: 25 }); } await p.waitForTimeout(200); await p.locator('.x-btn').filter({ visible: true, hasText: /^\s*rechercher\s*$/ }).first().click(); }, CH, (r) => (new URL(r.url()).searchParams.get('query') || '') === t);
        const n = attendu(t, true);
        ok(`1. Périmés, ${quoi} : total écran = base`, n > 0 && e.total === n && e.rangs > 0, e.total + ' / ' + n);
      }
    });

    await section('2. Tiers payants', async () => {
      for (const [xtype, statut, nomE] of [['tierspayantmanager', 'enable', 'actifs'], ['tierspayantdesactive', 'disable', 'désactivés']]) {
        const o = { route: /tierspayant\/list/, grille: '#OGrid', champ: '#rechecher', champs: ['lg_TIERS_PAYANT_ID'] };
        await ouvrir(p, xtype, '#OGrid');
        const base = (t) => lignes(`SELECT tp.lg_TIERS_PAYANT_ID FROM t_tiers_payant tp JOIN t_type_tiers_payant ty USING (lg_TYPE_TIERS_PAYANT_ID) WHERE tp.str_STATUT = '${statut}' AND (tp.str_NAME LIKE '${sql(t)}%' OR tp.str_FULLNAME LIKE '${sql(t)}%' OR tp.str_CODE_ORGANISME LIKE '${sql(t)}%' OR ty.str_LIBELLE_TYPE_TIERS_PAYANT LIKE '${sql(t)}%')`).map((x) => x[0]);
        /* nom complet que ni le nom, ni le code, ni le type ne donnent : seule la colonne « Nom complet » le trouve */
        const complet = q(`SELECT x.t FROM (SELECT TRIM(LEFT(str_FULLNAME, 12)) t FROM t_tiers_payant WHERE str_STATUT = '${statut}' AND CHAR_LENGTH(TRIM(str_FULLNAME)) > 4 AND str_FULLNAME REGEXP '^[A-Za-z]') x
          WHERE NOT EXISTS (SELECT 1 FROM t_tiers_payant y LEFT JOIN t_type_tiers_payant ty USING (lg_TYPE_TIERS_PAYANT_ID) WHERE y.str_STATUT = '${statut}' AND (y.str_NAME LIKE CONCAT(x.t, '%') OR y.str_CODE_ORGANISME LIKE CONCAT(x.t, '%') OR ty.str_LIBELLE_TYPE_TIERS_PAYANT LIKE CONCAT(x.t, '%'))) ORDER BY x.t LIMIT 1`);
        const court = q(`SELECT LEFT(tp.str_NAME, 5) FROM t_tiers_payant tp WHERE tp.str_STATUT = '${statut}' AND tp.str_NAME REGEXP '^[A-Za-z]{5}' ORDER BY tp.lg_TIERS_PAYANT_ID LIMIT 1`);
        if (!complet) { console.log('SANS OBJET  2. Tiers payants ' + nomE + ' : aucun nom complet différent du nom dans cette base'); }
        for (const [quoi, t] of [['sans texte', ''], ['nom', court], ['nom complet', complet]].filter((x) => x[0] === 'sans texte' || x[1])) {
          const e = await chercher(p, o, t.trim()), b = base(t.trim());
          /* aucun organisme de ce statut dans la base (plaque : aucun desactive) : l'ecran doit etre vide lui aussi */
          if (quoi === 'sans texte' && b.length === 0) { ok(`2. Tiers payants ${nomE} : aucun dans la base, écran vide`, e.total === 0 && e.l.length === 0, e.total); continue; }
          ok(`2. Tiers payants ${nomE}, recherche par ${quoi} : total écran = base`, b.length > 0 && e.total === b.length && e.l.length > 0 && e.l.every((r) => b.includes(r[0])), e.total + ' / ' + b.length);
        }
      }
    });

    await section('3. Bons par organisme', async () => {
      const R = /facture-subro\/list/;
      const m = await p.evaluate(() => { let r = null; Ext.ComponentQuery.query('navigation')[0].getStore().getRootNode().cascadeBy((n) => { if (n.get('id') === 'facturesubrogatoireother') { r = [n.parentNode.get('text'), n.get('text')]; } }); return r; });
      await vues.ouvrirMenu(p, m[0], m[1]);
      await p.waitForFunction(() => Ext.ComponentQuery.query('#query').some((c) => c.isVisible(true)), null, { timeout: 60000 }); await p.waitForTimeout(1500);
      const G = '#' + await p.evaluate(() => { let c = Ext.ComponentQuery.query('#query').filter((x) => x.isVisible(true))[0].ownerCt; while (c && !c.down('gridview')) { c = c.ownerCt; } return (c.isXType('grid') ? c : c.down('gridpanel')).getId(); });
      const jour = q("SELECT DATE(p.dt_UPDATED) j FROM t_preenregistrement p WHERE p.str_STATUT = 'is_Closed' AND p.lg_TYPE_VENTE_ID <> '1' AND p.int_PRICE > 0 AND p.b_IS_CANCEL = 0 GROUP BY j HAVING COUNT(*) > 40 AND SUM(EXISTS (SELECT 1 FROM t_ayant_droit a JOIN t_client c ON c.lg_CLIENT_ID = p.lg_CLIENT_ID WHERE a.lg_AYANTS_DROITS_ID = p.lg_AYANTS_DROITS_ID AND a.str_FIRST_NAME <> c.str_FIRST_NAME)) > 0 ORDER BY j DESC LIMIT 1");
      await vues.saisir(p, '#dtStart', fr(jour)); await vues.saisir(p, '#dtEnd', fr(jour)); await p.waitForTimeout(500);
      const chercherBon = async (t) => { const e = await recharger(p, R, G, async () => { await vues.cliquer(p, '#query'); await p.keyboard.press('Control+A'); await p.keyboard.press('Delete'); if (t) { await p.keyboard.type(t, { delay: 20 }); } await p.waitForTimeout(200); await vues.cliquer(p, '#rechercher'); }, ['id'], (r) => (new URL(r.url()).searchParams.get('query') || '').trim() === t.trim());
        await p.waitForTimeout(500);
        const t2 = await p.evaluate(() => ['nbreBonSug', 'montant'].map((i) => { const c = Ext.ComponentQuery.query('#' + i).filter((x) => x.isVisible(true))[0]; return Number(String(c.getValue()).replace(/[^0-9-]/g, '')); }));
        return { total: e.total, nb: t2[0], montant: t2[1] }; };
      const tout = await chercherBon('');
      ok('3. Bons par organisme, sans texte : liste non vide, nombre de bons = lignes', tout.total > 0 && tout.nb === tout.total, JSON.stringify(tout));
      /* perimetre de la liste : celui de la requete sans texte ; la recherche ne fait que le reduire */
      const socle = `FROM t_preenregistrement_compte_client_tiers_payent cp JOIN t_preenregistrement p USING (lg_PREENREGISTREMENT_ID) JOIN t_compte_client_tiers_payant ct USING (lg_COMPTE_CLIENT_TIERS_PAYANT_ID) JOIN t_tiers_payant tp ON tp.lg_TIERS_PAYANT_ID = ct.lg_TIERS_PAYANT_ID JOIN t_compte_client cc ON cc.lg_COMPTE_CLIENT_ID = ct.lg_COMPTE_CLIENT_ID JOIN t_client c ON c.lg_CLIENT_ID = cc.lg_CLIENT_ID LEFT JOIN t_ayant_droit ayd ON ayd.lg_AYANTS_DROITS_ID = p.lg_AYANTS_DROITS_ID
        WHERE p.str_STATUT = 'is_Closed' AND cp.str_STATUT = 'is_Closed' AND p.b_IS_CANCEL = 0 AND p.int_PRICE > 0 AND DATE(p.dt_UPDATED) = '${jour}'`;
      const n0 = lignes(`SELECT COUNT(*), SUM(cp.int_PRICE) ${socle}`)[0].map(Number);
      ok('3. Bons par organisme, sans texte : nombre et montant = base', tout.total === n0[0] && tout.montant === n0[1], JSON.stringify([tout, n0]));
      const filtre = (t) => { const v = sql(t); return `AND (cp.str_REF_BON LIKE '${v}%' OR ct.str_NUMERO_SECURITE_SOCIAL LIKE '${v}%' OR tp.str_NAME LIKE '${v}%' OR c.str_FIRST_NAME LIKE '${v}%' OR c.str_LAST_NAME LIKE '${v}%' OR CONCAT(c.str_FIRST_NAME, ' ', c.str_LAST_NAME) LIKE '${v}%' ${['p.str_%_CUSTOMER', 'ayd.str_%'].map((m) => { const [a, b] = ['FIRST_NAME', 'LAST_NAME'].map((x) => m.replace('%', x)); return `OR ${a} LIKE '${v}%' OR ${b} LIKE '${v}%' OR CONCAT(${a}, ' ', ${b}) LIKE '${v}%'`; }).join(' ')} OR p.str_REF LIKE '${v}%' OR p.str_REF_TICKET LIKE '${v}%')`; };
      /* les textes cherches viennent de la base et ne sont jamais ecrits dans la sortie */
      const [nom, prenom, ref, ticket, bon] = lignes(`SELECT c.str_FIRST_NAME, c.str_LAST_NAME, p.str_REF, IFNULL(p.str_REF_TICKET, ''), cp.str_REF_BON ${socle} AND c.str_FIRST_NAME REGEXP '^[A-Za-z]{3,}$' AND c.str_LAST_NAME REGEXP '^[A-Za-z]{4,}' AND c.str_FIRST_NAME NOT LIKE CONCAT(c.str_LAST_NAME, '%') AND CHAR_LENGTH(cp.str_REF_BON) > 3 ORDER BY cp.lg_PREENREGISTREMENT_COMPTE_CLIENT_PAYENT_ID LIMIT 1`)[0];
      for (const [quoi, t] of [['numéro de bon', bon], ['nom', nom], ['prénom', prenom], ['nom et prénom', nom + ' ' + prenom], ['référence de la vente', ref], ['numéro de ticket', ticket]].filter((x) => x[1])) {
        const e = await chercherBon(t), n = lignes(`SELECT COUNT(*), IFNULL(SUM(cp.int_PRICE), 0) ${socle} ${filtre(t)}`)[0].map(Number);
        ok(`3. Bons par organisme, recherche par ${quoi} : lignes, nombre et montant = base`, n[0] > 0 && e.total === n[0] && e.nb === n[0] && e.montant === n[1], JSON.stringify([e, n]));
      }
      /* vente au nom d'un ayant droit : le nom AFFICHE dans la ligne et celui garde sur la vente (regle de l'ancienne page)
         different de celui du titulaire */
      const [ayd] = lignes(`SELECT ayd.str_FIRST_NAME, ayd.str_LAST_NAME ${socle} AND CHAR_LENGTH(ayd.str_FIRST_NAME) > 2 AND ayd.str_FIRST_NAME NOT LIKE CONCAT(c.str_FIRST_NAME, '%') AND ayd.str_FIRST_NAME NOT LIKE CONCAT(c.str_LAST_NAME, '%') ORDER BY cp.lg_PREENREGISTREMENT_COMPTE_CLIENT_PAYENT_ID LIMIT 1`);
      ok('3. Jeu d\'essai : un bon au nom d\'un ayant droit différent du titulaire', !!ayd);
      if (ayd) {
        const t = (ayd[0] + ' ' + ayd[1]).trim(), e = await chercherBon(t), n = lignes(`SELECT COUNT(*), IFNULL(SUM(cp.int_PRICE), 0) ${socle} ${filtre(t)}`)[0].map(Number);
        ok('3. Bons par organisme, recherche par le nom affiché (ayant droit) : lignes, nombre et montant = base', n[0] > 0 && e.total === n[0] && e.nb === n[0] && e.montant === n[1], JSON.stringify([e, n]));
      }
    });
  });
  finir();
})();
