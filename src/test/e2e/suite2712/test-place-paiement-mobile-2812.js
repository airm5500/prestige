/* RETOUR DU 28/12 (point 0) : PLACE DES CHAMPS DE L'ENCAISSEMENT QUAND TOUT EST ACTIF.
 *
 * KEY_CODE_TRANSACTION_MOBILE a 1 et paiement reparti sur deux operateurs (ORANGE puis WAVE), a 1280x600 et 1366x768 :
 *  - tous les champs de l'encaissement sont entiers, sans chevauchement ; l'ecran n'est pas plus haut qu'en especes ;
 *  - chaque code porte le nom de son operateur, lisible en entier, a cote du champ correspondant ;
 *  - bouton Terminer visible (a 600 points de haut : en especes) ; la grille garde au moins trois lignes d'articles ;
 *  - parcours au clavier : Entree passe du premier code au second ;
 *  - un seul operateur : un seul champ ; retour aux especes : plus aucun champ, la grille reprend sa place.
 *  - client avec un ticket monnaie : bandeau, second mode et deux codes ensemble tiennent ; la case « Utiliser », refusee hors
 *    especes, laisse place a « en especes seulement » et revient avec les especes ;
 * La vente n'est pas terminee. Ventes, caisse et parametre remis (audits/commun.js).
 */
const path = require('path'); const os = require('os');
const L = require('../ligne-comptant/commun'); const vues = require('../outils/vues'); const { ok, A } = L;
const CLE = 'KEY_CODE_TRANSACTION_MOBILE', NOM = 'ZZPLACE', TM = 'ZZE2ETM' + String(Date.now()).slice(-6);
(async () => {
  A.parametre(CLE, '1'); A.parametre('KEY_TICKET_MONNAIE_UTILISATION_ACTIF', '1'); A.parametre('KEY_TICKET_MONNAIE_CREATION_ACTIF', '1'); A.parametre('KEY_PRIX_REF_CAISSE', '0');
  const P = [1, 2, 3].map((i) => L.produitSimple(120 + i)); A.ouvrirCaisse();
  const { b, p, api, erreurs } = await L.connecterEtOuvrirVente();
  const messages = async () => { for (let i = 0; i < 4; i++) { if (!await vues.texteMessage(p).catch(() => '')) { break; } await vues.repondre(p, 'ok').catch(() => {}); await p.waitForTimeout(400); } };
  const client = async () => {
    if (!await p.evaluate(() => Ext.ComponentQuery.query('clientLambda').some((w) => w.isVisible()))) { return; }
    await p.evaluate((n) => { const s = Ext.ComponentQuery.query('clientLambda #lambdaClientGrid')[0].getStore(); s.getProxy().extraParams = Ext.apply(s.getProxy().extraParams || {}, { query: n }); s.load(); }, NOM);
    const l = p.locator('.x-window:visible .x-grid-row').filter({ hasText: NOM }).first(); await l.waitFor({ timeout: 20000 }); await l.locator('.x-action-col-icon').first().click(); await p.waitForTimeout(1500); await messages(); };
  const mesure = () => p.evaluate(() => {
    const Q = 'doventemanager #contenu ', v = {}, c = {};
    ['ticketMonnaieDispo', 'typeReglement', 'montantRecu', 'btnExtraMode', 'montantExtra', 'codeMobile', 'codeMobileExtra', 'montantRemis'].forEach((i) => { const x = Ext.ComponentQuery.query(Q + '#' + i)[0]; if (x && x.isVisible(true)) { c[i] = x; v[i] = x.getEl().dom.getBoundingClientRect(); } });
    const t = Ext.ComponentQuery.query(Q + '[xtype=toolbar] #btnCloture')[0].getEl().dom.getBoundingClientRect(), ids = Object.keys(v), dehors = ids.filter((i) => v[i].top < 0 || v[i].left < 0 || v[i].right > innerWidth + 1 || v[i].bottom > t.top + 1 || v[i].width < 30);
    const mele = []; ids.forEach((a, i) => ids.slice(i + 1).forEach((d) => { if (v[a].left < v[d].right - 1 && v[d].left < v[a].right - 1 && v[a].top < v[d].bottom - 1 && v[d].top < v[a].bottom - 1) { mele.push(a + '/' + d); } }));
    const lib = ['codeMobile', 'codeMobileExtra'].filter((i) => c[i]).map((i) => { const l = c[i].labelEl.dom, r = document.createRange(); r.selectNodeContents(l); return { t: l.textContent.trim(), coupe: r.getBoundingClientRect().height > 30 || r.getBoundingClientRect().right > c[i].inputEl.dom.getBoundingClientRect().left + 1, champ: Math.round(c[i].inputEl.getWidth()) }; });
    const g = Ext.ComponentQuery.query(Q + '#gridContainer gridpanel')[0] || testextjs.app.getController('VenteCtr').getVnogrid(), gv = g.getView().getEl().dom, ligne = gv.querySelector('.x-grid-row');
    const defile = Ext.ComponentQuery.query('doventemanager')[0].getEl().dom; let e = defile, d = null; for (; e; e = e.parentElement) { const s = getComputedStyle(e); if (/auto|scroll/.test(s.overflowY) && e.scrollHeight > e.clientHeight + 1) { d = e.scrollHeight; break; } }
    const z = c.ticketMonnaieDispo, bandeau = z ? { texte: z.getEl().dom.innerText.replace(/\s+/g, ' ').trim(), utiliser: z.down('#utiliserTicketMonnaie').isVisible() } : null;
    return { bandeau, ids, dehors, mele, lib, terminer: t.left >= 0 && t.right <= innerWidth && t.top >= 0 && t.bottom <= innerHeight && t.width > 40, petit: innerHeight < 700, lignes: Math.floor(gv.clientHeight / ligne.getBoundingClientRect().height), defile: d }; });
  let serre = 99; /* articles visibles avec tous les champs, a 1280x600 */
  let haut = 0; /* hauteur de l'ecran en especes, avant tout champ : rien ne doit l'agrandir */
  const juger = (t, m, champs, extra) => ok(t, ['typeReglement', 'montantRecu'].concat(extra ? ['btnExtraMode', 'montantExtra', 'codeMobile', 'codeMobileExtra'] : []).every((i) => m.ids.includes(i)) && !m.dehors.length && !m.mele.length && (m.terminer || (m.petit && t.indexOf('espèces') < 0)) && (m.defile || 0) <= haut && m.lignes >= 3 && m.lib.length === champs && m.lib.every((x) => !x.coupe && x.champ >= 60), JSON.stringify(m));
  try {
    const cree = await api('POST', '../api/v1/client/add/lambda', { strFIRSTNAME: NOM, strLASTNAME: L.MARQUE + 'PL', strADRESSE: '', lgTYPECLIENTID: '6', consentSms: 'false' }); if (cree.data && cree.data.lgCLIENTID) { A.etat.clients.push(cree.data.lgCLIENTID); }
    L.exec(`INSERT INTO ticket_monnaie (id, numero, montant_recu, montant_du, montant_remis, montant_initial, solde, emplacement_id, createur_id, statut, client_id, controle_requis) VALUES ('${TM}', '${TM}', 1000, 750, 0, 750, 750, '1', '${A.ADMIN}', 'EN_COURS', '${cree.data.lgCLIENTID}', 0)`);
    await L.nouvelleVente(p); for (const x of P) { await L.taperArticle(p, L.cip(x)); await messages(); } L.noterVente(await L.venteCourante(p));
    const tailles = [[1280, 600], [1366, 768]], poser = async ([w, h]) => { await p.setViewportSize({ width: w, height: h }); await p.waitForTimeout(1500); };
    const espece = {}; for (const t of tailles) { await poser(t); espece[t[0]] = await mesure(); haut = Math.max(haut, espece[t[0]].defile || 0); juger(`${t.join('x')}, espèces : aucun champ de code`, espece[t[0]], 0); }
    await vues.cliquer(p, 'doventemanager #contenu #typeReglement'); await p.locator('.x-boundlist-item:visible').filter({ hasText: /^\s*ORANGE\s*$/ }).first().click(); await p.waitForTimeout(1500); await client(); await p.waitForTimeout(1200);
    for (const t of tailles) { await poser(t); juger(`${t.join('x')}, un opérateur : un champ, écran pas plus haut qu'en espèces`, await mesure(), 1); }
    await p.locator('.vp-btn-extra:visible').first().click({ force: true }); await p.waitForFunction(() => { const w = Ext.ComponentQuery.query('reglementGrid')[0]; return w && w.isVisible() && w.down('gridpanel').getStore().getCount() > 0; }, null, { timeout: 20000 });
    await p.waitForTimeout(800); await p.locator('.x-window:visible .x-grid-row').filter({ hasText: /^\s*\d*\s*WAVE\s*$/ }).first().click(); await p.waitForTimeout(1500); await client(); await p.waitForTimeout(1000);
    for (const t of tailles) { await poser(t); const m = await mesure(); if (m.petit) { serre = m.lignes; } await p.screenshot({ path: path.join(process.env.CAPTURES || os.tmpdir(), `paiement-2812-${t[0]}.png`) });
      juger(`${t.join('x')}, deux opérateurs et deux codes : entiers, sans chevauchement, écran pas plus haut qu'en espèces`, m, 2, true); ok(`${t.join('x')} : bandeau du ticket monnaie lisible, « en espèces seulement », sans case à cocher`, m.bandeau && /750/.test(m.bandeau.texte) && /en espèces seulement/.test(m.bandeau.texte) && !m.bandeau.utiliser, JSON.stringify(m.bandeau)); ok(`${t.join('x')} : chaque code au nom de son opérateur`, m.lib.length === 2 && /ORANGE/i.test(m.lib[0].t) && /WAVE/i.test(m.lib[1].t), JSON.stringify(m.lib)); }
    await p.click('#' + await p.evaluate(() => Ext.ComponentQuery.query('doventemanager #contenu #codeMobile')[0].inputEl.dom.id)); await p.waitForTimeout(300); /* ExtJS selectionne le contenu 30 ms apres le clic */ await p.keyboard.type('ab12', { delay: 40 }); await p.keyboard.press('Enter'); await p.waitForTimeout(400);
    ok('Entrée passe du premier code au second', await p.evaluate(() => document.activeElement === Ext.ComponentQuery.query('doventemanager #contenu #codeMobileExtra')[0].inputEl.dom));
    await poser(tailles[0]); await vues.cliquer(p, 'doventemanager #contenu #typeReglement'); await p.locator('.x-boundlist-item:visible').filter({ hasText: /^\s*ESPECES?\s*$/i }).first().click(); await p.waitForTimeout(1800); await messages(); const f = await mesure();
    juger('Retour aux espèces : plus aucun champ de code', f, 0); ok('Retour aux espèces : « Utiliser » revient si le client est gardé', !(await p.evaluate(() => { const c = Ext.ComponentQuery.query('doventemanager')[0]; return !!c && !!testextjs.app.getController('VenteCtr').getClient(); })) || (f.bandeau && f.bandeau.utiliser && !/seulement/.test(f.bandeau.texte)), JSON.stringify(f.bandeau)); ok('Retour aux espèces : la grille garde au moins sa place', f.lignes >= serre, f.lignes + ' / ' + serre);
    ok('Aucune erreur JavaScript', erreurs.length === 0, erreurs.join(' | '));
  } catch (e) { await p.screenshot({ path: path.join(os.tmpdir(), 'paiement-2812-echec.png') }).catch(() => {}); ok('Parcours sans exception', false, e.stack); } finally { await b.close(); L.exec(`DELETE FROM ticket_monnaie WHERE id = '${TM}'`); A.nettoyer(); }
  process.exit(A.bilan() ? 1 : 0);
})();
