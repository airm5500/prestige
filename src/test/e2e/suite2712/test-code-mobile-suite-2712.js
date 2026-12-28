/* SUITE DU PLAN DU 27/12, POINT 3 : 4 DERNIERS CARACTERES D'UNE TRANSACTION MOBILE MONEY.
 *
 * Ecran de vente reel, compte e2e :
 *  - parametre a 0 : aucun champ, vente en especes et vente mixte cloturees comme avant, code NULL en base ;
 *  - parametre a 1 : especes seules, aucun champ ; vente mixte (especes + part mobile), champ montre, cloture sans code
 *    refusee en clair (rien en base), saisie « ab-9z » gardee « AB9Z » sur la seule part mobile ;
 *  - rapprochement : reglements en base = saisie ; detail de la vente (Ventes terminées) montre les 4 caracteres ;
 *  - serveur : cloture de l'ecran sans code refusee (CODE_MOBILE) ; sans essaiCloture (application mobile), acceptee ;
 *  - annulation : le code suit la vente annulee ; 1280x600 : champ entier et bouton Terminer visibles.
 * Ventes, caisse et parametres remis (audits/commun.js).
 */
const L = require('../ligne-comptant/commun');
const vues = require('../outils/vues');
const { ok, q, A } = L;
const CLE = 'KEY_CODE_TRANSACTION_MOBILE', NOM = 'ZZMIXTE';
const nombre = (v) => Number(String(v === undefined || v === null ? '' : v).replace(/[^\d-]/g, '')) || 0;
const regler = (v) => L.exec(`UPDATE t_parameters SET str_VALUE = '${v}' WHERE str_KEY = '${CLE}'`);
const codes = (v) => q(`SELECT IFNULL(GROUP_CONCAT(CONCAT_WS('/', type_regelement, montant, IFNULL(code_transaction, 'null')) ORDER BY type_regelement SEPARATOR ' ; '), 'aucun') FROM vente_reglement WHERE vente_id = '${v}'`);
const statut = (v) => q(`SELECT str_STATUT FROM t_preenregistrement WHERE lg_PREENREGISTREMENT_ID = '${v}'`);
const toastTexte = (p) => p.evaluate(() => Array.from(document.querySelectorAll('[class*=toast]')).filter((e) => e.offsetParent).map((e) => e.innerText).join(' | '));

(async () => {
  A.parametre(CLE, '0'); A.parametre('KEY_PRIX_REF_CAISSE', '0');
  const P = [L.produitSimple(120), L.produitSimple(121)];
  A.ouvrirCaisse();
  const sess = await L.connecterEtOuvrirVente(); const { p, api, erreurs } = sess;
  await p.context().route((u) => /\/api\/v1\/vente\/ticket\//.test(u.href) && !/apercu/.test(u.href), (r) => r.fulfill({ status: 200, contentType: 'application/json', body: '{"success":true}' }));
  const fermer = async () => { for (let i = 0; i < 4; i++) { const t = await vues.texteMessage(p).catch(() => ''); if (!t) { break; } await vues.repondre(p, /imprimer le ticket/i.test(t) ? 'no' : 'ok').catch(() => {}); await p.waitForTimeout(400); } };
  const champs = () => p.evaluate(() => ['codeMobile', 'codeMobileExtra'].map((i) => Ext.ComponentQuery.query('doventemanager #contenu #' + i)[0]).map((c) => (c && c.isVisible(true) ? c.getFieldLabel() : null)));
  const recu = async (m) => { for (let i = 0; i < 3; i++) { await vues.cliquer(p, 'doventemanager #contenu #montantRecu'); await p.keyboard.press('Control+A'); await p.keyboard.type(String(m), { delay: 30 }); await p.waitForTimeout(300);
    if (nombre(await p.evaluate(() => Ext.ComponentQuery.query('doventemanager #contenu #montantRecu')[0].getValue())) === m) { break; } } };
  const preparer = async (mobile) => {
    await L.nouvelleVente(p);
    await L.taperArticle(p, L.cip(P[0])); await L.taperArticle(p, L.cip(P[1])); await fermer();
    const id = await L.venteCourante(p); L.noterVente(id);
    const net = await p.evaluate(() => Number(testextjs.app.getController('VenteCtr').getNetAmountToPay().montantNet));
    if (!mobile) { await recu(net); return { id, net }; }
    await recu(net - mobile); await p.keyboard.press('Enter');
    await vues.attendreMessage(p, 'associer un autre mode', 15000); await vues.repondre(p, 'yes');
    await p.waitForFunction(() => { const w = Ext.ComponentQuery.query('reglementGrid')[0]; return w && w.isVisible() && w.down('gridpanel').getStore().getCount() > 0; }, null, { timeout: 20000 });
    await p.locator('.x-window:visible .x-grid-row').filter({ hasText: /^\s*\d*\s*(orange|wave|mtn|moov)[^\n]*$/i }).first().click();
    await p.waitForTimeout(1500);
    if (await p.evaluate(() => Ext.ComponentQuery.query('clientLambda').some((w) => w.isVisible()))) {
      await p.evaluate((n) => { const s = Ext.ComponentQuery.query('clientLambda #lambdaClientGrid')[0].getStore(); s.getProxy().extraParams = Ext.apply(s.getProxy().extraParams || {}, { query: n }); s.load(); }, NOM);
      const l = p.locator('.x-window:visible .x-grid-row').filter({ hasText: NOM }).first(); await l.waitFor({ timeout: 20000 });
      await l.locator('.x-action-col-icon').first().click(); await p.waitForTimeout(1500); await fermer();
    }
    await vues.cliquer(p, 'doventemanager #contenu #montantExtra'); await p.keyboard.press('Control+A'); await p.keyboard.type(String(mobile), { delay: 30 }); await p.keyboard.press('Enter'); await p.waitForTimeout(500);
    await recu(net - mobile); await p.keyboard.press('Tab'); await p.waitForTimeout(400);
    return { id, net };
  };
  const terminer = async (attendu) => {
    const rep = p.waitForResponse((r) => /\/vente\/cloturer\/vno/.test(r.url()), { timeout: attendu ? 120000 : 5000 }).catch(() => null);
    await vues.cliquer(p, 'doventemanager #contenu [xtype=toolbar] #btnCloture');
    const r = await rep; const c = r ? await r.json().catch(() => ({})) : null; const envoi = r ? r.request().postData() : null;
    await p.waitForTimeout(900); const t = await toastTexte(p); await fermer(); return { c, envoi, t };
  };
  try {
    const cree = await api('POST', '../api/v1/client/add/lambda', { strFIRSTNAME: NOM, strLASTNAME: L.MARQUE + 'CM', strADRESSE: '', lgTYPECLIENTID: '6', consentSms: 'false' });
    if (cree.data && cree.data.lgCLIENTID) { A.etat.clients.push(cree.data.lgCLIENTID); }
    ok('Précondition : client d\'essai', !!(cree.data && cree.data.lgCLIENTID));

    /* ---- 0 : rien ne change ---- */
    const a = await preparer(0); const fa = await champs(); const ta = await terminer(true);
    ok('Paramètre 0, espèces : aucun champ, vente terminée, code NULL', fa.join() === ',' && ta.c.success === true && new RegExp(`^1/${a.net}/null$`).test(codes(a.id)), [fa.join(), codes(a.id)].join(' '));
    const m = await preparer(5); const fm = await champs(); const tm = await terminer(true);
    ok('Paramètre 0, vente mixte : aucun champ, vente terminée, code NULL', fm.join() === ',' && tm.c.success === true && codes(m.id).split(' ; ').length === 2 && !/[A-Z0-9]{4}$/.test(codes(m.id).replace(/null/g, '')), [fm.join(), codes(m.id)].join(' '));

    /* ---- 1 ---- */
    regler(1);
    const e = await preparer(0); const fe = await champs(); const te = await terminer(true);
    ok('Paramètre 1, espèces seules : aucun champ, vente terminée', fe.join() === ',' && te.c.success === true && /\/null$/.test(codes(e.id)), [fe.join(), codes(e.id)].join(' '));
    const x = await preparer(5); const fx = await champs();
    ok('Paramètre 1, 5 F en mobile money : un seul champ, au nom de l\'opérateur', fx.filter(Boolean).length === 1 && /^N° \S/.test(fx.filter(Boolean)[0]), fx.join('|'));
    const sans = await terminer(false);
    ok('Terminer sans le code : refus en clair, rien envoyé, vente toujours ouverte', sans.c === null && /4 derniers caract/.test(sans.t) && statut(x.id) !== 'is_Closed' && codes(x.id) === 'aucun', [JSON.stringify(sans.c), sans.t, statut(x.id)].join(' '));
    ok('Le curseur est dans le champ du code', await p.evaluate(() => { const c = Ext.ComponentQuery.query('doventemanager #contenu #codesMobile textfield').filter((k) => k.isVisible(true))[0]; return document.activeElement === c.inputEl.dom; }));
    await p.setViewportSize({ width: 1280, height: 600 }); await p.waitForTimeout(900);
    const vue = await p.evaluate(() => { const c = Ext.ComponentQuery.query('doventemanager #contenu #codesMobile textfield').filter((k) => k.isVisible(true))[0], b = Ext.ComponentQuery.query('doventemanager #contenu [xtype=toolbar] #btnCloture')[0];
      c.inputEl.dom.scrollIntoView({ block: 'nearest' }); const v = (el) => { const r = el.getBoundingClientRect(), h = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2); return r.width > 40 && r.left >= 0 && r.right <= innerWidth && r.bottom <= innerHeight && !!h && (el === h || el.contains(h) || h.contains(el)); };
      return [v(c.inputEl.dom), v(b.getEl().dom), Math.round(c.inputEl.getWidth())]; });
    ok('1280x600 : champ du code et bouton Terminer visibles, champ d\'au moins 70 points', vue[0] && vue[1] && vue[2] >= 70, vue.join());
    await p.setViewportSize({ width: 1500, height: 900 }); await p.waitForTimeout(700);
    await p.evaluate(() => { Ext.ComponentQuery.query('doventemanager #contenu #codesMobile textfield').filter((k) => k.isVisible(true))[0].focus(true); }); await p.waitForTimeout(200);
    await p.keyboard.type('ab-9z', { delay: 40 });
    const lu = await p.evaluate(() => Ext.ComponentQuery.query('doventemanager #contenu #codesMobile textfield').filter((k) => k.isVisible(true))[0].getValue());
    const tx = await terminer(true); const cx = codes(x.id).split(' ; ');
    ok('« ab-9z » puis Terminer aussitôt : « AB9Z » en base, vente terminée ; code sur la seule part mobile', tx.c && tx.c.success === true && cx.length === 2 && cx.some((l) => l === `1/${x.net - 5}/null`) && cx.some((l) => /^(?!1\/)\d+\/5\/AB9Z$/.test(l)), [lu, cx.join(' ; ')].join(' '));
    const d = await L.detailVente(p, x.id);
    ok('Rapprochement : le détail de la vente rend le même code', JSON.stringify(d).includes('AB9Z'), JSON.stringify((d.data || {}).reglements));

    /* ---- serveur ---- */
    const corps = JSON.parse(tx.envoi); const vno = A.venteComptant(api);
    const directe = async (essai, code) => { const v = await vno.ajouter(P[0], 1, null); const net = (await vno.net(v)).montantNet;
      const c = Object.assign({}, corps, { venteId: v, montantRecu: net, montantPaye: net, totalRecap: net, montantRemis: 0, essaiCloture: essai, data: await vno.net(v),
        reglements: corps.reglements.filter((r) => String(r.typeReglement) !== '1').map((r) => Object.assign({}, r, { montant: net, montantAttentu: net, montantVerse: net, codeTransaction: code })) });
      c.typeRegleId = c.reglements[0].typeReglement; if (!essai) { delete c.essaiCloture; }
      return { v, r: await api('POST', '../api/v1/vente/cloturer/vno', c) }; };
    const s1 = await directe('e2e-' + Date.now(), null);
    ok('Serveur : clôture de l\'écran sans code refusée (CODE_MOBILE), vente ouverte, aucun règlement', s1.r.success === false && /CODE_MOBILE/.test(JSON.stringify(s1.r)) && codes(s1.v) === 'aucun', JSON.stringify(s1.r).slice(0, 200));
    const s2 = await directe(null, null);
    ok('Serveur : application mobile sans le champ, vente acceptée', s2.r.success === true && /\/null$/.test(codes(s2.v)), JSON.stringify(s2.r).slice(0, 200));
    const s3 = await directe(null, 'MP2612.77-kl');
    ok('Serveur : numéro complet, 4 derniers gardés', s3.r.success === true && /\/77KL$/.test(codes(s3.v)), codes(s3.v));

    /* relecture de Codex : parametre a 0, un code fourni (borne, mobile) n'est pas enregistre */
    regler(0);
    const s0 = await directe(null, 'TX987654'); regler(1);
    ok('Serveur, paramètre 0 : un code fourni n\'est pas enregistré', s0.r.success === true && /\/null$/.test(codes(s0.v)), codes(s0.v));
    /* deux operateurs, l'un paye a la borne : sa reference ne va que sur sa part ; reference trop courte : code demande */
    const deux = await p.evaluate(() => { const c = testextjs.app.getController('VenteCtr'), t = Array.from({ length: 40 }, (x, i) => String(i + 1)).filter((i) => c.isMobileMode(i)), avant = [c.paiementMobileVente, c.codeMobileActif]; const f = (ref, actif) => { c.codeMobileActif = actif;
        c.paiementMobileVente = { typeReglement: t[0], referenceFournisseur: ref }; const r = { reglements: [{ typeReglement: t[0], montant: 6000 }, { typeReglement: t[1], montant: 4000 }] }; const s = c.poserCodesMobile(r); return [s, r.reglements[0].codeTransaction || null, r.reglements[1].codeTransaction || null]; };
      const r = [f('XXAB12', true), f('XXAB12', false), f('A12', true)]; c.paiementMobileVente = avant[0]; c.codeMobileActif = avant[1]; return r; });
    ok('Deux opérateurs : la référence de la borne reste sur sa part, l\'autre code est demandé ; paramètre 0 : aucun', JSON.stringify(deux) === '[[false,"AB12",null],[true,null,null],[false,null,null]]', JSON.stringify(deux));

    /* ---- annulation ---- */
    await L.annulerVente(p, L.vente(x.id).ref);
    const copie = q(`SELECT IFNULL(MAX(lg_PREENREGISTREMENT_ID), '') FROM t_preenregistrement WHERE lg_PREENGISTREMENT_ANNULE_ID = '${x.id}'`);
    ok('Annulation : la vente annulée garde le code de la transaction', !!copie && /AB9Z/.test(codes(copie)) && /AB9Z/.test(codes(x.id)), [copie, codes(copie)].join(' '));
    ok('Aucune erreur JavaScript', erreurs.length === 0, erreurs.join(' | '));
  } catch (e2) {
    await p.screenshot({ path: (process.env.TEMP || '.') + '/code-mobile-echec.png' }).catch(() => {});
    ok('Parcours sans exception', false, e2.stack);
  } finally { await sess.b.close(); A.nettoyer(); }
  process.exit(A.bilan() ? 1 : 0);
})();
