/* DEMANDE DU 17/12 : PASTILLE « ANNULATION ANTÉRIEURE » DANS LE SUIVI DES MOUVEMENTS D'UN ARTICLE.
 * Decision : le stock debut / fin du jour reste tel quel ; la ligne-jour du suivi qui porte un mouvement d'annulation a
 * la date de la vente (t_annulation_datee) recoit une pastille, au survol « Annulation antérieure … saisie le … par …,
 * motif » (libelle de la liste seulement : le commentaire libre peut etre nominatif).
 *
 * Jeu d'essai (preparation par les API des ecrans) sur un meme produit, quantites differentes :
 *  - A : 3 boites, ramenee a J-2, annulee a la date de la vente (motif « Autre » + commentaire ZZCOMMENTAIRE si la liste
 *    en a un, sinon « Erreur de saisie ») ;
 *  - B : 2 boites, du jour, annulation ordinaire (aucune pastille) ;
 *  - C : 1 boite, ramenee a J-1, non annulee (aucune pastille).
 * Controles :
 *  - rapprochement API (suivi et suivi complet) = base : pastille sur exactement les jours de t_annulation_datee du
 *    produit (J-2), quantite, utilisateur et motif = base, aucune ailleurs ; commentaire libre absent ;
 *  - ecran « Suivi mouvement article2 » (clics) : produit cherche, « Voir détail », pastille sur la ligne J-2 seule,
 *    infobulle au survol ;
 *  - ergonomie de la fenetre de detail a 1280×600, 1366×768, 1920×1080 : fenetre dans l'ecran, pastille entiere et
 *    atteinte, molette jusqu'a la derniere ligne, bouton « imprimer » visible et non recouvert.
 * Tout le jeu d'essai est retire (ventes, annulations, motifs, traces, droit), stocks remis.
 */
const C = require('../audits/commun');
const V = require('../outils/vues');
const { ok, q, exec, ADMIN } = C;

const jour = (n) => { const d = new Date(); d.setDate(d.getDate() + n); return d; };
const iso = (d) => d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0');
const fr = (d) => String(d.getDate()).padStart(2, '0') + '/' + String(d.getMonth() + 1).padStart(2, '0') + '/' + d.getFullYear();
const J3 = jour(-3), J2 = jour(-2), J1 = jour(-1), AUJ = new Date();
const DROIT = 'P_BT_ANNULER_VENTE_DATEE';

function versJour(id, j) {
  const t = iso(j) + ' 10:00:00';
  exec(`UPDATE t_preenregistrement SET dt_CREATED = '${t}', dt_UPDATED = '${t}', completion_date = '${t}', checked = 1 WHERE lg_PREENREGISTREMENT_ID = '${id}';`
    + `UPDATE t_preenregistrement_detail SET dt_CREATED = '${t}', dt_UPDATED = '${t}' WHERE lg_PREENREGISTREMENT_ID = '${id}';`
    + `UPDATE mvttransaction SET mvtdate = '${iso(j)}', createdAt = '${t}', checked = 1 WHERE pkey = '${id}';`
    + `UPDATE vente_reglement SET mvtDate = '${t}' WHERE vente_id = '${id}';`
    + `UPDATE t_recettes SET dt_CREATED = '${t}', dt_UPDATED = '${t}' WHERE str_REF_FACTURE = '${id}';`
    + `UPDATE hmvtproduit h JOIN t_preenregistrement_detail d ON d.lg_PREENREGISTREMENT_DETAIL_ID = h.lg_PREENREGISTREMENT_DETAIL_ID`
    + ` SET h.mvtdate = '${iso(j)}', h.createdAt = '${t}' WHERE d.lg_PREENREGISTREMENT_ID = '${id}';`);
}

(async () => {
  C.ouvrirCaisse();
  const P = C.produit(12, 50);
  const droitId = q(`SELECT IFNULL(MAX(lg_PRIVELEGE_ID), '') FROM t_privilege WHERE str_NAME = '${DROIT}'`);
  const ajoutes = [];
  /* Codex 17/12 : droit retire meme si le test s'arrete avant son bloc protege (connexion en echec, exception) */
  process.on('exit', () => { if (ajoutes.length) { try { exec(`DELETE FROM t_role_privelege WHERE lg_ROLE_PRIVILEGE IN ('${ajoutes.join("','")}')`); } catch (e) { /* deja retire */ } } });
  for (const r of q(`SELECT GROUP_CONCAT(lg_ROLE_ID) FROM t_role_user WHERE lg_USER_ID = '${ADMIN}'`).split(',').filter(Boolean)) {
    if (droitId && q(`SELECT COUNT(*) FROM t_role_privelege WHERE lg_ROLE_ID = '${r}' AND lg_PRIVILEGE_ID = '${droitId}'`) === '0') {
      const id = 'ZZAUDIT-S-' + Date.now() + '-' + r.slice(0, 8);
      exec(`INSERT INTO t_role_privelege (lg_ROLE_PRIVILEGE, lg_ROLE_ID, lg_PRIVILEGE_ID, dt_CREATED, dt_UPDATED) VALUES ('${id}', '${r}', '${droitId}', NOW(), NOW())`);
      ajoutes.push(id);
    }
  }
  C.parametre('KEY_ANNULATION_DATEE_RECUL_J', '7');
  C.parametre('KEY_IMPRIMER_TICKET_CAISSE', '0');
  const sess = await C.connecter();
  const { p, api } = sess;
  const ventes = [];
  const login = q(`SELECT str_LOGIN FROM t_user WHERE lg_USER_ID = '${ADMIN}'`);
  try {
    const VC = C.venteComptant(api);
    const A = await VC.vendre(P, 3), B = await VC.vendre(P, 2), Cc = await VC.vendre(P, 1);
    ventes.push(A, B, Cc);
    versJour(A, J2); versJour(Cc, J1);
    const autre = q("SELECT IFNULL(MAX(id), '') FROM t_motif_vente_annulation WHERE statut = 'enable' AND texte_libre = 1");
    const motifA = autre ? { motifId: autre, commentaire: 'ZZCOMMENTAIRE' } : { motifId: 'MVA_SAISIE', commentaire: '' };
    const libelleA = q(`SELECT libelle FROM t_motif_vente_annulation WHERE id = '${motifA.motifId}'`);
    const ra = await api('POST', '../api/v1/vente-motifs/annulation-datee/' + A, motifA);
    const rb = await api('POST', '../api/v1/vente-motifs/annulation/' + B, { motifId: 'MVA_SAISIE', commentaire: '' });
    ok('Précondition : A annulée à la date de la vente, B annulée ce jour, C intacte', ra.success === true && rb.success === true, (ra.msg || '') + ' / ' + (rb.msg || ''));

    /* base : jours du produit portant une annulation datee */
    const base = q(`SELECT CONCAT(h.mvtdate, '|', ABS(h.qteMvt), '|', u.str_LOGIN, '|', t.motif) FROM t_annulation_datee t
      JOIN t_preenregistrement_detail d ON d.lg_PREENREGISTREMENT_ID = t.annulation_id
      JOIN hmvtproduit h ON h.lg_PREENREGISTREMENT_DETAIL_ID = d.lg_PREENREGISTREMENT_DETAIL_ID JOIN t_user u ON u.lg_USER_ID = t.user_id
      WHERE h.lg_FAMILLE_ID = '${P.id}' AND h.lg_EMPLACEMENT_ID = '1' AND h.mvtdate BETWEEN '${iso(J3)}' AND '${iso(AUJ)}'`).split(/\r?\n/).filter(Boolean);
    ok('Précondition : commentaire libre témoin enregistré', !autre || q(`SELECT motif FROM t_annulation_datee WHERE vente_id = '${A}'`).endsWith('ZZCOMMENTAIRE'));
    ok('Base : une seule annulation datée sur le produit, à J-2, 3 boîtes', base.length === 1 && base[0].startsWith(iso(J2) + '|3|' + login), base.join(' ; '));

    for (const route of ['monitoringproduct', 'monitoringproduct-complet']) {
      const r = await api('GET', `../api/v1/produit/${route}?produitId=${P.id}&dtStart=${iso(J3)}&dtEnd=${iso(AUJ)}&start=0&limit=50`);
      const lignes = r.data || [];
      const marquees = lignes.filter((x) => x.annulationsDatees && x.annulationsDatees.length);
      const a = marquees[0] && marquees[0].annulationsDatees[0];
      ok(`Rapprochement ${route} : pastille sur exactement la ligne J-2 (aucune sur B du jour ni sur C)`, lignes.length >= 3 && marquees.length === 1 && marquees[0].dateOp === fr(J2),
        lignes.map((x) => x.dateOp + (x.annulationsDatees ? '*' : '')).join(' '));
      const saisieBase = q(`SELECT DATE_FORMAT(dt_saisie, '%d/%m/%Y %H:%i') FROM t_annulation_datee WHERE vente_id = '${A}'`);
      ok(`Rapprochement ${route} : jours de B (aujourd'hui) et C (J-1) présents, sans pastille`, [fr(J1), fr(AUJ)].every((d) => lignes.some((x) => x.dateOp === d && !x.annulationsDatees)));
      ok(`Rapprochement ${route} : une seule entrée sur J-2, heure de saisie = base`, marquees.length === 1 && marquees[0].annulationsDatees.length === 1 && !!a && a.saisie === saisieBase, (a && a.saisie) + ' / ' + saisieBase);
      ok(`Rapprochement ${route} : quantité, utilisateur, motif = base ; commentaire libre absent`, !!a && a.quantite === 3 && a.utilisateur === login
        && a.motif === libelleA && !JSON.stringify(r).includes('ZZCOMMENTAIRE') && /^\d\d\/\d\d\/\d{4} \d\d:\d\d$/.test(a.saisie), JSON.stringify(a));
    }

    /* ecran : « Suivi mouvement article2 », produit cherche, « Voir détail » */
    const nomP = q(`SELECT str_NAME FROM t_famille WHERE lg_FAMILLE_ID = '${P.id}'`);
    const cip = q(`SELECT int_CIP FROM t_famille WHERE lg_FAMILLE_ID = '${P.id}'`);
    for (const [l, h] of [[1280, 600], [1366, 768], [1920, 1080]]) {
      await p.setViewportSize({ width: l, height: h });
      await p.waitForTimeout(500);
      await V.ouvrirEcran(p, 'GESTION DU STOCK', 'Suivi mouvement article2', 'monitoringproduct');
      await p.waitForFunction(() => { const g = Ext.ComponentQuery.query('monitoringproduct gridpanel')[0]; return g && g.isVisible(true); }, null, { timeout: 60000 });
      await p.waitForTimeout(1000);
      await V.saisirPeriode(p, 'monitoringproduct #dtEnd', fr(J3), fr(AUJ)).catch(async () => {
        await V.saisir(p, 'monitoringproduct #dtStart', fr(J3)); await V.saisir(p, 'monitoringproduct #dtEnd', fr(AUJ)); });
      await V.saisir(p, 'monitoringproduct #query', cip || nomP);
      await V.cliquer(p, 'monitoringproduct #rechercher');
      await p.waitForFunction((id) => { const s = Ext.ComponentQuery.query('monitoringproduct gridpanel')[0].getStore(); return !s.isLoading() && s.findExact('produitId', id) >= 0; }, P.id, { timeout: 60000 });
      const idLigne = await p.evaluate((id) => { const g = Ext.ComponentQuery.query('monitoringproduct gridpanel')[0], s = g.getStore(); return g.getView().getNode(s.getAt(s.findExact('produitId', id))).id; }, P.id);
      await p.locator(`#${idLigne} img[data-qtip="Voir détail"]`).first().click();
      await p.waitForFunction(() => { const w = Ext.ComponentQuery.query('window[title^="Détail de l"]').filter((x) => x.isVisible()); const g = w[0] && w[0].down('gridpanel'); return g && !g.getStore().isLoading() && g.getStore().getCount() > 0; }, null, { timeout: 60000 });
      await p.waitForTimeout(800);
      const vue = await p.evaluate(() => {
        const w = Ext.ComponentQuery.query('window[title^="Détail de l"]').filter((x) => x.isVisible())[0], g = w.down('gridpanel');
        const lignes = g.getView().getNodes().map((n) => ({ date: (n.querySelector('td') || {}).innerText.replace(/\s*A$/, '').trim(), pastille: !!n.querySelector('.pastille-annulation-datee') }));
        const rw = w.getEl().dom.getBoundingClientRect(), b = w.down('#imprimer'), rb = b.getEl().dom.getBoundingClientRect(), cb = document.elementFromPoint(rb.left + rb.width / 2, rb.top + rb.height / 2);
        return { lignes, fenetre: rw.left >= 0 && rw.top >= 0 && rw.right <= window.innerWidth && rw.bottom <= window.innerHeight,
          imprimer: rb.width > 0 && rb.bottom <= window.innerHeight && !!cb && b.getEl().dom.contains(cb) };
      });
      const marquees = vue.lignes.filter((x) => x.pastille).map((x) => x.date);
      ok(`${l}×${h} : écran de détail, pastille sur la ligne J-2 seule`, marquees.length === 1 && marquees[0].startsWith(fr(J2)), vue.lignes.map((x) => x.date + (x.pastille ? '*' : '')).join(' '));
      const pastille = p.locator('.pastille-annulation-datee').filter({ visible: true }).first();
      await pastille.scrollIntoViewIfNeeded().catch(() => {});
      const bp = await pastille.boundingBox().catch(() => null);
      const atteinte = bp ? await p.evaluate(([x, y]) => { const e = document.elementFromPoint(x, y); return !!e && e.classList.contains('pastille-annulation-datee'); }, [bp.x + bp.width / 2, bp.y + bp.height / 2]) : false;
      ok(`${l}×${h} : pastille entière et atteinte par la souris`, !!bp && bp.width >= 12 && bp.x + bp.width <= l && bp.y + bp.height <= h && atteinte, JSON.stringify(bp));
      if (bp) {
        await p.mouse.move(bp.x + bp.width / 2, bp.y + bp.height / 2);
        await p.waitForTimeout(1500);
      }
      const bulle = await p.evaluate(() => Array.from(document.querySelectorAll('.x-tip')).filter((t) => t.offsetWidth > 0).map((t) => t.innerText).join(' | '));
      ok(`${l}×${h} : infobulle « Annulation antérieure », saisie le, par ${login}, motif ; sans commentaire libre`, /Annulation antérieure/.test(bulle) && /saisie le \d\d\/\d\d\/\d{4}/.test(bulle)
        && bulle.includes(login) && bulle.includes(libelleA) && !bulle.includes('ZZCOMMENTAIRE'), bulle);
      ok(`${l}×${h} : fenêtre de détail dans l'écran, « imprimer » visible et non recouvert`, vue.fenetre && vue.imprimer, JSON.stringify({ fenetre: vue.fenetre, imprimer: vue.imprimer }));
      const gv = await p.evaluate(() => { const w = Ext.ComponentQuery.query('window[title^="Détail de l"]').filter((x) => x.isVisible())[0]; const r = w.down('gridpanel').getView().getEl().dom.getBoundingClientRect(); return { x: r.left + r.width / 2, y: r.top + Math.min(r.height / 2, 60) }; });
      await p.mouse.move(gv.x, gv.y);
      for (let i = 0; i < 6; i++) { await p.mouse.wheel(0, 300); await p.waitForTimeout(150); }
      const derniere = await p.evaluate(() => { const w = Ext.ComponentQuery.query('window[title^="Détail de l"]').filter((x) => x.isVisible())[0], v = w.down('gridpanel').getView();
        const n = v.getNodes(), d = n[n.length - 1].getBoundingClientRect(), r = v.getEl().dom.getBoundingClientRect(); return d.bottom <= r.bottom + 1 && d.top >= r.top - 1 && d.bottom <= window.innerHeight; });
      ok(`${l}×${h} : molette : dernière ligne du détail visible`, derniere);
      await p.evaluate(() => Ext.ComponentQuery.query('window[title^="Détail de l"]').forEach((w) => w.close()));
      await p.waitForTimeout(400);
    }
    ok('Aucune erreur JavaScript', sess.erreurs.length === 0, sess.erreurs.join(' | '));
  } catch (e) {
    ok('Déroulé sans exception', false, e.stack);
  } finally {
    await sess.b.close().catch(() => {});
    if (ventes.length) { exec(`DELETE FROM t_annulation_datee WHERE vente_id IN ('${ventes.filter(Boolean).join("','")}')`); }
    if (ajoutes.length) { exec(`DELETE FROM t_role_privelege WHERE lg_ROLE_PRIVILEGE IN ('${ajoutes.join("','")}')`); }
    C.nettoyer();
    process.exit(C.bilan() ? 1 : 0);
  }
})();
