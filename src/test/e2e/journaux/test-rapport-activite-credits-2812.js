/* APPAUL, 28/12 : MENU « RAPPORT ACTIVITE », ONGLET « CREDITS ACCORDES » A 0 POUR UN JOUR QUI A DES VENTES A CREDIT.
 * Le dernier jour de la periode etait exclu en entier. Par l'ecran, a 1280x600 : un seul jour, plusieurs jours, un jour
 * sans credit (chaque recherche part de la derniere page de la precedente), recherche d'un organisme. Rapprochement : titre de l'onglet = lignes de la grille = totaux du bas = PDF =
 * base, organisme par organisme (une vente a deux organismes compte pour chacun avec sa part, avant : tout au premier).
 * Coherence : somme des jours = periode. Lecture seule ; le droit du menu est prete au compte d'essai puis repris. */
const A = require('../audits/commun');
const vues = require('../outils/vues');
const ENV_E2E = require('../outils/poste');
const { execFileSync } = require('child_process');
const fs = require('fs'), os = require('os'), path = require('path');
const { ok, q } = A;
const droit = require('../support/privilege-essai')(q, A.exec, ENV_E2E.LOGIN, 'P_SM_RECAP');
const lignes = (s) => (s ? s.split(/\r?\n/).filter(Boolean) : []);
const DE = ` FROM t_preenregistrement p JOIN mvttransaction m ON m.pkey = p.lg_PREENREGISTREMENT_ID AND m.typeTransaction = 1 AND m.lg_EMPLACEMENT_ID = '1'
  JOIN t_preenregistrement_compte_client_tiers_payent c ON c.lg_PREENREGISTREMENT_ID = p.lg_PREENREGISTREMENT_ID JOIN t_compte_client_tiers_payant l ON l.lg_COMPTE_CLIENT_TIERS_PAYANT_ID = c.lg_COMPTE_CLIENT_TIERS_PAYANT_ID
  JOIN t_tiers_payant t ON t.lg_TIERS_PAYANT_ID = l.lg_TIERS_PAYANT_ID WHERE p.str_STATUT = 'is_Closed' AND p.imported = 0 AND p.lg_TYPE_VENTE_ID <> '5'`;
const bornes = (a, b) => ` AND p.dt_UPDATED >= '${a}' AND p.dt_UPDATED < '${b}' + INTERVAL 1 DAY`;
const base = (a, b) => ({ parTp: lignes(q(`SELECT CONCAT_WS('|', TRIM(t.str_NAME), COUNT(DISTINCT p.lg_PREENREGISTREMENT_ID), SUM(c.int_PRICE))${DE}${bornes(a, b)} GROUP BY t.lg_TIERS_PAYANT_ID`)).map((x) => x.trim()).sort(),
  total: q(`SELECT CONCAT_WS('|', COUNT(DISTINCT p.lg_PREENREGISTREMENT_ID), IFNULL(SUM(c.int_PRICE), 0))${DE}${bornes(a, b)}`) });

(async () => {
  let sess;
  try {
    droit.remettre(); droit.accorder();
    /* le jour recent qui a des ventes a deux organismes, et le jour a credit qui le precede */
    const jour = q(`SELECT DATE(x.d) FROM (SELECT p.dt_UPDATED d, COUNT(DISTINCT t.lg_TIERS_PAYANT_ID) n${DE} GROUP BY p.lg_PREENREGISTREMENT_ID HAVING n > 1 ORDER BY d DESC LIMIT 1) x`);
    const avant = q(`SELECT MAX(DATE(p.dt_UPDATED))${DE} AND p.dt_UPDATED < '${jour}'`);
    const b1 = base(jour, jour), b0 = base(avant, avant), b2 = base(avant, jour);
    ok('Précondition : deux jours de ventes à crédit, dont une vente à deux organismes', b1.parTp.length > 1 && b0.parTp.length > 0, `${avant} ${b0.total} / ${jour} ${b1.total}`);
    sess = await A.connecter();
    const { p, api } = sess;
    await p.setViewportSize({ width: 1280, height: 600 });
    await p.waitForFunction(() => { const n = Ext.ComponentQuery.query('navigation')[0]; return n && n.getStore().getRootNode().findChild('id', 'recap', true); }, null, { timeout: 60000 });
    const menu = await p.evaluate(() => { const r = Ext.ComponentQuery.query('navigation')[0].getStore().getRootNode().findChild('id', 'recap', true); return r ? [r.parentNode.get('text'), r.get('text')] : null; });
    await vues.ouvrirMenu(p, menu[0], menu[1]);
    const calme = async () => { await p.waitForTimeout(700); await p.waitForFunction(() => { const g = Ext.ComponentQuery.query('recap #creditaccorde')[0]; return g && !g.getStore().isLoading() && !Ext.Ajax.isLoading() && !Ext.MessageBox.isVisible(); }, null, { timeout: 90000 }); await p.waitForTimeout(400); };
    await calme();
    const fr = (d) => d.split('-').reverse().join('/');
    const saisir = async (cmp, v) => { await vues.cliquer(p, 'recap ' + cmp); await p.waitForTimeout(300); await p.keyboard.press('Control+A'); await p.keyboard.type(v, { delay: 20 }); await p.keyboard.press('Tab'); };
    const lire = async (a, b) => {
      await saisir('#dtStart', fr(a)); await saisir('#dtEnd', fr(b));
      await vues.cliquer(p, 'recap #rechercher');
      await calme();
      return p.evaluate(async () => { const c = testextjs.app.getController('RecapCtr'), s = Ext.ComponentQuery.query('recap #creditaccorde')[0].getStore(), l = s.getRange().map((r) => r.data);
        const b = Ext.ComponentQuery.query('recap #creditaccorde pagingtoolbar')[0]; /* bouton « page suivante » ; reste sur la derniere page */
        for (let n = 2; l.length < s.getTotalCount() && n < 60; n++) { await new Promise((r) => { s.on('load', r, null, { single: true }); b.moveNext(); }); s.getRange().forEach((r) => l.push(r.data)); }
        return { titre: c.getOngletCredits().tab.getEl().dom.innerText.replace(/\s+/g, ' ').trim(), nb: c.getTotalnb().getValue(), montant: c.getTotalmontant().getValue(), lignes: l.map((x) => [String(x.libelleTiersPayant).trim(), x.nbreBons, x.montant].join('|')).sort() }; });
    };
    const chiffres = (e) => (e.titre.replace(/[.\s](?=\d{3})/g, '').match(/-?\d+/g) || []).join('|');
    const verifier = (nom, e, b) => {
      ok(nom + ' : titre de l\'onglet = base (bons, montant)', chiffres(e) === b.total, e.titre + ' / ' + b.total);
      ok(nom + ' : totaux du bas = base', [e.nb, e.montant].join('|') === b.total, [e.nb, e.montant].join('|'));
      ok(nom + ' : chaque organisme = base (bons, part)', JSON.stringify(e.lignes) === JSON.stringify(b.parTp), e.lignes.length + ' / ' + b.parTp.length + ' ' + b.parTp.filter((x) => !e.lignes.includes(x)).slice(0, 3).join(' ; '));
      ok(nom + ' : somme des organismes = total', e.lignes.reduce((t, x) => t + Number(x.split('|').pop()), 0) === Number(b.total.split('|')[1]));
    };
    const e2 = await lire(avant, jour);
    verifier('Période de ' + avant + ' à ' + jour, e2, b2);
    const e1 = await lire(jour, jour);
    verifier('Un seul jour (' + jour + ')', e1, b1);
    const jours = [avant, jour].map((d) => Number(base(d, d).total.split('|')[1]));
    /* aucun credit entre ces deux jours : la periode ne contient qu'eux */
    ok('Cohérence : somme des jours = période', jours[0] + jours[1] === Number(e2.montant), jours.join(' + ') + ' / ' + e2.montant);
    /* PDF de l'onglet : chaque ligne (bons, montant, clients) et le total (bons et clients distincts) */
    const pdf = async (recherche) => {
      const b64 = await p.evaluate(async (u) => { const r = await fetch(u); const t = new Uint8Array(await r.arrayBuffer()); let s = ''; t.forEach((x) => { s += String.fromCharCode(x); }); return btoa(s); }, `../api/v1/recap/credits/pdf?dtStart=${jour}&dtEnd=${jour}&query=${encodeURIComponent(recherche)}`);
      const f = path.join(os.tmpdir(), 'recap-credits-' + process.pid + '.pdf');
      fs.writeFileSync(f, Buffer.from(b64, 'base64'));
      const l = execFileSync('pdftotext', ['-layout', f, '-'], { encoding: 'utf8' }).split('\n');
      fs.unlinkSync(f);
      const nombres = l.map((x) => x.trimEnd().match(/^(.*?)\s{2,}(-?[\d.,\s\u00a0\u202f]*\d)$/)).filter(Boolean)
        .map((m) => ({ nom: m[1].trim(), n: m[2].split(/\s{2,}/).map((v) => v.replace(/[^\d-]/g, '')) })).filter((x) => x.n.length === 3);
      return { total: nombres.filter((x) => /^TOTAL/.test(x.nom)).map((x) => x.n.join('|')).pop(), lignes: nombres.filter((x) => !/^TOTAL/.test(x.nom)).map((x) => x.n.slice(0, 2).join('|')).sort() };
    };
    const clients = (f) => q(`SELECT COUNT(DISTINCT k.lg_CLIENT_ID)${DE.replace(' WHERE ', ' JOIN t_compte_client k ON k.lg_COMPTE_CLIENT_ID = l.lg_COMPTE_CLIENT_ID WHERE ')}${bornes(jour, jour)}${f}`);
    const p1 = await pdf('');
    const attendu = b1.parTp.map((x) => x.split('|').slice(-2).join('|')).sort();
    ok('PDF des crédits : chaque ligne (bons, montant) = base, aucune en trop', JSON.stringify(p1.lignes) === JSON.stringify(attendu), p1.lignes.length + ' / ' + attendu.length);
    ok('PDF des crédits : total = base (une vente à deux organismes compte une fois)', p1.total === b1.total + '|' + clients(''), p1.total + ' / ' + b1.total + '|' + clients(''));
    /* recherche de chacun des organismes d'une vente partagee : lignes, titre, totaux, PDF */
    const vente = q(`SELECT p.lg_PREENREGISTREMENT_ID${DE}${bornes(jour, jour)} GROUP BY 1 HAVING COUNT(DISTINCT t.lg_TIERS_PAYANT_ID) > 1 LIMIT 1`);
    for (const nom of lignes(q(`SELECT DISTINCT TRIM(t.str_NAME)${DE} AND p.lg_PREENREGISTREMENT_ID = '${vente}'`))) {
      const filtre = ` AND (t.str_NAME LIKE '${nom.replace(/'/g, "''")}%' OR t.lg_TYPE_TIERS_PAYANT_ID IN (SELECT y.lg_TYPE_TIERS_PAYANT_ID FROM t_type_tiers_payant y WHERE y.str_LIBELLE_TYPE_TIERS_PAYANT LIKE '${nom.replace(/'/g, "''")}%'))`;
      const bf = q(`SELECT CONCAT_WS('|', COUNT(DISTINCT p.lg_PREENREGISTREMENT_ID), IFNULL(SUM(c.int_PRICE), 0))${DE}${bornes(jour, jour)}${filtre}`);
      await p.evaluate(() => { const o = testextjs.app.getController('RecapCtr').getOngletCredits(); o.up('tabpanel').setActiveTab(o); });
      await p.waitForTimeout(500);
      await saisir('#query', nom);
      const e = await lire(jour, jour);
      ok('Recherche d\'un organisme d\'une vente partagée : titre, totaux et lignes = sa part en base', chiffres(e) === bf && [e.nb, e.montant].join('|') === bf && e.lignes.reduce((t, x) => t + Number(x.split('|').pop()), 0) === Number(bf.split('|')[1]), [e.titre, e.nb, e.montant].join(' | ') + ' / ' + bf);
      const pf = await pdf(nom);
      ok('Même recherche : total du PDF = base', pf.total === bf + '|' + clients(filtre), pf.total + ' / ' + bf + '|' + clients(filtre));
    }
    await vues.cliquer(p, 'recap #query'); await p.waitForTimeout(300); await p.keyboard.press('Control+A'); await p.keyboard.press('Delete');
    /* jour sans credit : tout a 0, rien de la recherche precedente */
    const vide = await lire('2001-01-02', '2001-01-02');
    ok('Jour sans crédit : 0 bon, aucune ligne', chiffres(vide) === '0|0' && vide.lignes.length === 0, vide.titre);
    /* carte du haut : « Total crédit » = organismes + differes ; ici, jamais moins que l'onglet */
    const carte = await api('GET', `../api/v1/recap/dashboard?dtStart=${jour}&dtEnd=${jour}`);
    ok('« Total crédit » de la carte au moins égal à l\'onglet (il ajoute les différés)', Number(carte.data.montantCredit) >= Number(e1.montant) && Number(e1.montant) > 0, carte.data.montantCredit + ' / ' + e1.montant);
    /* decision du 28/12 : comptant = tous les encaissements ; ecran (carte), service, impression du rapport */
    const d = carte.data;
    ok('Comptant + crédit = montant net, parts = 100 %', d.montantComptant + d.montantCredit === d.montantNet && d.pourcentageComptant + d.pourcentageCredit === 100 && d.pourcentageCredit === Math.round(d.montantCredit * 100 / d.montantNet), [d.montantComptant, d.montantCredit, d.montantNet, d.pourcentageComptant, d.pourcentageCredit].join(' | '));
    const encaisse = (d.reglements || []).filter((x) => x.libelle !== 'Différé').reduce((t, x) => t + Number(x.montant), 0);
    ok('Comptant = somme des modes de règlement (arrondis de caisse près)', Math.abs(encaisse - d.montantComptant) <= 500, encaisse + ' / ' + d.montantComptant);
    await lire(jour, jour);
    const affiche = await p.evaluate(() => Array.from(document.querySelectorAll('#panelCa tr')).map((t) => t.innerText.replace(/[.\s\u00a0](?=\d{3})/g, '').replace(/\s+/g, ' ').trim()));
    const ligne = (n) => ((affiche.filter((x) => x.startsWith(n))[0] || '').slice(n.length).match(/-?\d+/g) || []).join('|');
    ok('Carte à l\'écran = service', ligne('Total comptant') === d.montantComptant + '|' + d.pourcentageComptant && ligne('Total crédit') === d.montantCredit + '|' + d.pourcentageCredit, affiche.slice(-2).join(' / '));
    ok('Aucune erreur JavaScript', sess.erreurs.length === 0, sess.erreurs.join(' ; '));
  } catch (e) {
    ok('Parcours sans exception', false, e.stack);
  } finally {
    if (sess) { await sess.b.close().catch(() => {}); }
    droit.reprendre();
    process.exit(A.bilan() ? 1 : 0);
  }
})();
