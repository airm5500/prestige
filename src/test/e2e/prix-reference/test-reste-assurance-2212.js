/* DEMANDE DU 22/12/2026 : la 2e assurance saisie au-dessus de ce qui reste de la ligne. Le taux est garde, le calcul ne
 * change pas, la caisse est prevenue sous la grille ; la question des 100 % annonce les montants.
 *
 * Client assure : A = RO a 80 % (prioritaire), B = RC1 a 20 %, C2 = 2e produit temoin ; quantite 2 puis 1. Vrai chemin
 * de la caisse. Montants du message = net du serveur = base = ticket. Tout est retire a la fin.
 * Lancement seul : node src/test/e2e/prix-reference/test-reste-assurance-2212.js
 */
const C = require('./commun');
const L = require('../ligne-comptant/commun');
const { ok, q, A } = C;
const parts = (s) => { const r = {}; ((s.data || {}).tierspayants || []).forEach((t) => { r[t.compteTp] = t.tpnet; }); return r; };
const message = (p) => p.evaluate(() => { const m = Ext.ComponentQuery.query('doventemanager #messageReferenceTp').filter((x) => x.isVisible())[0];
  if (!m) { return { texte: '', nature: '' }; }
  const d = m.el.dom, b = d.getBoundingClientRect(), g = Ext.ComponentQuery.query('doventemanager #venteGrid')[0].getEl().dom.getBoundingClientRect();
  const k = /vp-ref-message-(question|ko|ok|attention)/.exec(d.className);
  return { texte: d.textContent, nature: k ? k[1] : '', entier: d.scrollWidth <= d.clientWidth + 1 && d.scrollHeight <= d.clientHeight + 1 && b.right <= innerWidth && b.bottom <= innerHeight,
    dessous: b.top >= g.bottom - 1, grille: Math.round(g.height) }; });
const n0 = (n) => String(n).replace(/\B(?=(\d{3})+(?!\d))/g, '.');
const dit = (texte, n) => texte.replace(/[\s\u00a0\u202f.]/g, '').includes(String(n));

(async () => {
  A.parametre('KEY_PRIX_REF_CAISSE', '1');
  A.parametre('KEY_LIGNE_COMPTANT_VO', '1');
  A.parametre('KEY_PRIX_REF_BASE_PAR_TP', '1');
  A.parametre('KEY_PRISE_EN_CHARGE_TOTALE', '1');
  const TA = A.tiersPayant('RA-A', '1'), TB = A.tiersPayant('RA-B', '1');
  const P1 = C.produitSansReference(12), P2 = C.produitSansReference(13), CIP1 = C.cip(P1), CIP2 = C.cip(P2);
  A.ouvrirCaisse();
  const sess = await C.connecterEtOuvrirVente(), { p, api } = sess;
  try {
    const cl = await A.clientAssure(api, 'RAST', [{ tp: TA, taux: 80 }, { tp: TB, taux: 20 }]);
    const cA = cl.clientId + '-L0', cB = cl.clientId + '-L1';
    await C.passerEnAssurance(p); await C.choisirClient(p, C.MARQUE + ' RAST'); await C.saisirBon(p, 1, C.MARQUE + '-BON-RA');
    await C.taperArticle(p, CIP1); await C.taperArticle(p, CIP2);
    const v = await C.venteCourante(p); C.noterVente(v);
    await C.saisirQuantite(p, CIP1, 2);
    await C.ajouterTiersPayant(p, TB); await C.saisirBon(p, 2, C.MARQUE + '-BON-RAB');
    const T1 = P1.pu * 2, a1 = Math.round(T1 * 0.8), r1 = T1 - a1, a2 = Math.round(P2.pu * 0.8), r2 = P2.pu - a2;
    const base = () => q("SELECT GROUP_CONCAT(CONCAT_WS('/', d.lg_FAMILLE_ID, d.int_QUANTITY, d.int_PRICE, IFNULL(d.tp_premier_id, '-')) ORDER BY d.lg_FAMILLE_ID SEPARATOR ';') FROM t_preenregistrement_detail d WHERE d.lg_PREENREGISTREMENT_ID = '" + v + "'")
      + ' ' + q("SELECT IFNULL(GROUP_CONCAT(CONCAT_WS('/', lg_COMPTE_CLIENT_TIERS_PAYANT_ID, int_PERCENT, int_PRICE) ORDER BY lg_COMPTE_CLIENT_TIERS_PAYANT_ID SEPARATOR ';'), '-') FROM t_preenregistrement_compte_client_tiers_payent WHERE lg_PREENREGISTREMENT_ID = '" + v + "'") + ' ' + C.saisiesGardees(P1.id);
    /* rail de droite : chaque montant affiche = net rendu par le serveur */
    const rail = async (quand) => { const srv = (await C.netServeur(sess, v)).data || {}, e = await p.evaluate(() => { const n = (i) => { const c = Ext.ComponentQuery.query('doventemanager #contenu #' + i)[0]; return c && c.isVisible() ? Number(String(c.getValue()).replace(/\D/g, '')) : null; };
      return { comptant: n('montantComptant'), partClient: n('montantPartClient'), net: n('montantNet'), tp: n('montantTp') }; });
      ok('Montants à droite = serveur (' + quand + ')', e.partClient === srv.montantPartClient && e.comptant === srv.montantComptant && (e.net === null || e.net === srv.montantNet) && (e.tp === null || e.tp === srv.montantTp), JSON.stringify([e, srv.montantPartClient, srv.montantComptant, srv.montantNet, srv.montantTp])); };
    /* le calcul de reference : B a 20 % */
    const s0 = parts(await C.netServeur(sess, v));
    ok('Départ : A 80 % et B 20 % (A ' + (a1 + a2) + ', B ' + (r1 + r2) + ')', Math.abs(s0[cA] - a1 - a2) <= 1 && Math.abs(s0[cB] - r1 - r2) <= 1, JSON.stringify(s0));

    /* 1. au-dessus du reste */
    for (const taux of [80, 90]) {
      const rep = await C.saisirEtEnregistrer(p, CIP1, TB, 'taux', taux);
      const m = await message(p), s = parts(await C.netServeur(sess, v)), demande = Math.round(T1 * taux / 100), l = await C.ligne(p, CIP1);
      ok('B à ' + taux + ' % : saisie gardée et message « il ne reste que ' + n0(r1) + ' »', rep.http === 200 && m.nature === 'attention' && m.texte.includes(taux + ' % demandé, soit ')
        && dit(m.texte, 'soit' + demande) && dit(m.texte, 'nerestequ' + 'e' + r1) && dit(m.texte, 'paiera' + r1) && m.texte.includes(TB), JSON.stringify(m));
      ok('B à ' + taux + ' % : le calcul est celui de 20 %, la cellule affiche ' + taux, JSON.stringify(s) === JSON.stringify(s0) && l.refs[1].taux === taux && !l.refs[1].premier, JSON.stringify(s) + ' ' + JSON.stringify(l.refs[1]));
    }
    await rail('B au-dessus du reste');
    let tx = 91;
    for (const [la, h] of [[1366, 768], [1280, 600], [1600, 900]]) {
      await p.setViewportSize({ width: la, height: h }); await p.waitForTimeout(700);
      await C.saisirEtEnregistrer(p, CIP1, TB, 'taux', tx++); /* saisie faite a cette taille d'ecran */
      const m = await message(p);
      ok(la + ' x ' + h + ' : message entier, sous la grille, sans la recouvrir', m.nature === 'attention' && m.entier && m.dessous && m.grille > 90, JSON.stringify(m));
    }
    /* 2. dans le reste : rien de nouveau */
    let rep = await C.saisirEtEnregistrer(p, CIP1, TB, 'taux', 10); let m = await message(p);
    ok('B à 10 % (sous le reste) : le message habituel, en vert', rep.http === 200 && m.nature === 'ok' && /retenus pour cette vente/.test(m.texte) && !/ne reste/.test(m.texte), JSON.stringify(m));
    rep = await C.saisirEtEnregistrer(p, CIP1, TB, 'taux', 20); m = await message(p);
    ok('B à 20 % (exactement le reste) : le message habituel', rep.http === 200 && m.nature === 'ok' && !/ne reste/.test(m.texte), JSON.stringify(m));

    /* 3. question des 100 % : montants annonces, rien d'ecrit */
    const avant = base();
    const question = async (tp) => { const r = p.waitForResponse((x) => /\/parts$/.test(x.url()), { timeout: 8000 }).catch(() => null); const t0 = Date.now(); await C.saisirCellule(p, CIP1, tp, 'taux', 100);
      const x = await r; const ms = Date.now() - t0; await p.waitForTimeout(400); return { ms, duree: x ? x.request().timing().responseEnd : -1, m: await message(p) }; };
    let k = await question(TA);
    ok('A à 100 % : « A passe en premier… soit ' + n0(T1) + '. B ne paiera plus rien (' + n0(r1) + ' avant) »', k.m.nature === 'question' && k.m.texte.includes(TA + ' passe en premier et paiera 100 % de cette ligne') && dit(k.m.texte, 'soit' + T1)
      && k.m.texte.includes(TB + ' ne paiera plus rien') && dit(k.m.texte, '(' + r1 + 'avant)') && /Entrée pour confirmer, Échap pour annuler/.test(k.m.texte), JSON.stringify(k));
    await p.keyboard.press('Escape'); await p.waitForTimeout(500);
    ok('Échap : rien n\'a changé en base', /saisie annulée/.test((await message(p)).texte) && base() === avant, base());
    k = await question(TB);
    ok('B à 100 % : « B… soit ' + n0(T1) + '. A ne paiera plus rien (' + n0(a1) + ' avant) »', k.m.nature === 'question' && dit(k.m.texte, 'soit' + T1) && k.m.texte.includes(TA + ' ne paiera plus rien') && dit(k.m.texte, '(' + a1 + 'avant)'), JSON.stringify(k));
    ok('Les montants arrivent en moins d\'une seconde', k.duree >= 0 && k.duree < 1000, k.duree + ' ms');
    { const vu = base(); ok('Question posée : lecture seule, base inchangée', vu === avant, avant + ' >>> ' + vu); }
    for (const [la, h] of [[1366, 768], [1280, 600], [1600, 900]]) { await p.keyboard.press('Escape'); await p.setViewportSize({ width: la, height: h }); await p.waitForTimeout(700); m = (await question(TB)).m; ok(la + ' x ' + h + ' : question entière sous la grille', m.nature === 'question' && m.entier && m.dessous, JSON.stringify(m)); }
    const conf = p.waitForResponse((x) => x.request().method() === 'PUT' && /\/premier$/.test(x.url()), { timeout: 30000 }).catch(() => null);
    await p.keyboard.press('Enter'); const cf = await conf; await p.waitForTimeout(1800);
    await rail('B confirmée en premier');
    let s = parts(await C.netServeur(sess, v));
    ok('Entrée : le net est ce que la question annonçait (B ' + T1 + ' et A 0 sur la ligne, 2e ligne intacte)', cf && cf.status() === 200 && Math.abs(s[cB] - T1 - r2) <= 1 && Math.abs(s[cA] - a2) <= 1, JSON.stringify(s));
    /* 4. la marque retiree par un autre taux au-dessus du reste */
    rep = await C.saisirEtEnregistrer(p, CIP1, TB, 'taux', 50); m = await message(p); s = parts(await C.netServeur(sess, v));
    ok('B repassée à 50 % : A reprend sa part, message « il ne reste que ' + n0(r1) + ' »', m.nature === 'attention' && dit(m.texte, 'soit' + Math.round(T1 / 2)) && dit(m.texte, 'paiera' + r1) && JSON.stringify(s) === JSON.stringify(s0), JSON.stringify(m) + JSON.stringify(s));
    /* retour Codex : une saisie lente ne remplace pas la question posee ensuite sur une autre ligne */
    await p.route((u) => /prix-reference\/vente\/[^/]+\/ligne\/[^/]+$/.test(u.pathname), async (r) => { const x = await r.fetch(); await new Promise((f) => setTimeout(f, 4500)); await r.fulfill({ response: x }); });
    const lente = p.waitForResponse((x) => x.request().method() === 'PUT' && /\/ligne\/[^/]+$/.test(x.url()), { timeout: 30000 }).catch(() => null);
    await C.saisirCellule(p, CIP1, TB, 'taux', 60); await p.waitForTimeout(300);
    await C.saisirCellule(p, CIP2, TB, 'taux', 100); await p.waitForTimeout(700); const q1 = await message(p); await lente; await p.waitForTimeout(300); const q2 = await message(p);
    ok('Saisie lente puis question sur l\'autre ligne : la question reste affichée', q1.nature === 'question' && q2.nature === 'question' && q2.texte === q1.texte, JSON.stringify([q1.texte, q2.texte]));
    await p.keyboard.press('Escape'); await p.unroute(() => true).catch(() => {}); await p.unrouteAll({ behavior: 'ignoreErrors' }).catch(() => {}); await p.waitForTimeout(2000);
    /* saisie lente refusee pendant une question : le refus se voit, et Entree ne confirme plus une question disparue */
    let premiers = 0; const compte = (x) => { if (x.method() === 'PUT' && /\/premier$/.test(x.url())) { premiers++; } }; p.on('request', compte);
    await p.route((u) => /prix-reference\/vente\/[^/]+\/ligne\/[^/]+$/.test(u.pathname), async (r) => { await new Promise((f) => setTimeout(f, 4500)); await r.fulfill({ status: 200, contentType: 'application/json', body: '{"success":false,"msg":"refus d\'essai"}' }); });
    const refus = p.waitForResponse((x) => x.request().method() === 'PUT' && /\/ligne\/[^/]+$/.test(x.url()), { timeout: 30000 }).catch(() => null);
    await C.saisirCellule(p, CIP1, TB, 'taux', 65); await p.waitForTimeout(300);
    await C.saisirCellule(p, CIP2, TB, 'taux', 100); await p.waitForTimeout(700); const f1 = await message(p); await refus; await p.waitForTimeout(400); const f2 = await message(p);
    await p.keyboard.press('Enter'); await p.waitForTimeout(1200);
    ok('Saisie lente refusée pendant une question : refus affiché, Entrée ne confirme rien', f1.nature === 'question' && f2.nature === 'ko' && /refus d.essai/.test(f2.texte) && premiers === 0, JSON.stringify([f1.nature, f2.texte, premiers]));
    /* refus arrive pendant que la page est tout en bas : il est visible quand meme */
    await p.setViewportSize({ width: 1280, height: 600 }); await p.waitForTimeout(700);
    const refus2 = p.waitForResponse((x) => x.request().method() === 'PUT' && /\/ligne\/[^/]+$/.test(x.url()), { timeout: 30000 }).catch(() => null);
    await C.saisirCellule(p, CIP1, TB, 'taux', 66); await p.waitForTimeout(300);
    const defile = await p.evaluate(() => { let z = Ext.ComponentQuery.query('doventemanager #venteGrid')[0].getEl().dom.parentNode; while (z && z !== document.body && !(z.scrollHeight > z.clientHeight + 1 && /auto|scroll/.test(getComputedStyle(z).overflowY))) { z = z.parentNode; } if (!z || z === document.body) { return null; } z.scrollTop = z.scrollHeight; return z.scrollTop; });
    await refus2; await p.waitForTimeout(900);
    const haut = await p.evaluate(() => { const d = Ext.ComponentQuery.query('doventemanager #messageReferenceTp').filter((x) => x.isVisible())[0].el.dom, b = d.getBoundingClientRect(), e = document.elementFromPoint(b.left + 20, b.top + 4); return { vu: !!e && (e === d || d.contains(e)), y: Math.round(b.top) }; });
    ok('Page défilée tout en bas : le refus reste visible', haut.vu, JSON.stringify([defile, haut]));
    await p.setViewportSize({ width: 1600, height: 900 }); await p.waitForTimeout(500);
    /* 3e releve de Codex : Entree gardee enfoncee, question cachee, reponse tardive de la confirmation precedente */
    await p.unrouteAll({ behavior: 'ignoreErrors' }).catch(() => {}); premiers = 0;
    await C.saisirCellule(p, CIP2, TB, 'taux', 100); await p.waitForTimeout(500);
    for (let i = 0; i < 5; i++) { await p.evaluate(() => (document.activeElement || document.body).dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', code: 'Enter', keyCode: 13, repeat: true, bubbles: true, cancelable: true }))); await p.waitForTimeout(40); }
    await p.waitForTimeout(900); m = await message(p);
    ok('Entrée gardée enfoncée : la question reste, rien n\'est confirmé', m.nature === 'question' && premiers === 0, JSON.stringify([m.nature, premiers]));
    if (m.nature !== 'question') { await C.saisirEtEnregistrer(p, CIP2, TB, 'taux', 21); await C.saisirEtEnregistrer(p, CIP2, TB, 'taux', 20); await C.saisirCellule(p, CIP2, TB, 'taux', 100); await p.waitForTimeout(500); }
    premiers = 0; await p.route((u) => /\/premier$/.test(u.pathname), async (r) => { await new Promise((f) => setTimeout(f, 4500)); await r.fulfill({ status: 200, contentType: 'application/json', body: '{"success":false,"msg":"refus tardif d\'essai"}' }); });
    await p.evaluate(() => Ext.ComponentQuery.query('ventevno')[0].afficherMessageReferenceTp(null)); await p.keyboard.press('Enter'); await p.waitForTimeout(700);
    ok('Question qui n\'est plus affichée : Entrée ne confirme rien', premiers === 0, premiers);
    await p.waitForTimeout(premiers ? 5500 : 0); premiers = 0;
    /* 4e releve de Codex : les montants arrives en retard ne reaffichent pas une question cachee */
    await p.route((u) => /\/parts$/.test(u.pathname), async (r) => { const x = await r.fetch(); await new Promise((f) => setTimeout(f, 2500)); await r.fulfill({ response: x }); });
    const montants = p.waitForResponse((x) => /\/parts$/.test(x.url()), { timeout: 15000 }).catch(() => null);
    await C.saisirCellule(p, CIP2, TB, 'taux', 100); await p.waitForTimeout(400); const h1 = await message(p);
    await p.evaluate(() => Ext.ComponentQuery.query('ventevno')[0].afficherMessageReferenceTp(null)); const recus = await montants; await p.waitForTimeout(500); const h2 = await message(p);
    await p.keyboard.press('Enter'); await p.waitForTimeout(700);
    ok('Montants en retard : la question cachée ne revient pas, Entrée ne confirme rien', !!recus && h1.nature === 'question' && h2.nature === '' && premiers === 0, JSON.stringify([!!recus, h1.nature, h2.nature, premiers]));
    await p.waitForTimeout(premiers ? 5500 : 0); premiers = 0;
    /* 5e releve de Codex : question sortie de l'ecran a la molette ; Entree la ramene, une seconde Entree confirme */
    await p.setViewportSize({ width: 1280, height: 600 }); await p.waitForTimeout(600);
    await C.saisirCellule(p, CIP2, TB, 'taux', 100); await p.waitForTimeout(3300); const e1 = await message(p);
    await p.mouse.move(640, 150); await p.mouse.wheel(0, -2000); await p.waitForTimeout(500); const e2 = await message(p);
    await p.keyboard.press('Enter'); await p.waitForTimeout(700); const e3 = await message(p), avantOui = premiers;
    await p.keyboard.press('Enter'); await p.waitForTimeout(700);
    ok('Question sortie de l\'écran à la molette : Entrée la ramène, la suivante confirme', e1.entier && !e2.entier && avantOui === 0 && e3.nature === 'question' && e3.entier && premiers === 1, JSON.stringify([e1.entier, e2.entier, avantOui, e3.nature, e3.entier, premiers]));
    await p.waitForTimeout(5500); premiers = 0; await p.setViewportSize({ width: 1600, height: 900 }); await p.waitForTimeout(500);
    const tard = p.waitForResponse((x) => /\/premier$/.test(x.url()), { timeout: 30000 }).catch(() => null);
    await C.saisirCellule(p, CIP1, TB, 'taux', 100); await p.waitForTimeout(500); await p.keyboard.press('Enter'); await p.waitForTimeout(400);
    await C.saisirCellule(p, CIP2, TB, 'taux', 100); await p.waitForTimeout(700); const g1 = await message(p); await tard; await p.waitForTimeout(500); const g2 = await message(p);
    await p.keyboard.press('Enter'); await p.waitForTimeout(900);
    ok('Confirmation refusée tardivement pendant une autre question : refus affiché, Entrée ne confirme pas l\'autre', g1.nature === 'question' && g2.nature === 'ko' && /refus tardif/.test(g2.texte) && premiers === 1, JSON.stringify([g1.nature, g2.texte, premiers]));
    await p.waitForTimeout(premiers > 1 ? 5500 : 0);
    p.off('request', compte); await p.unrouteAll({ behavior: 'ignoreErrors' }).catch(() => {}); await p.waitForTimeout(1500);
    /* 5. prix de reference plus bas : total des taux > 100 % sans depassement */
    const pa = Math.floor(P1.pu * 0.6);
    await C.saisirEtEnregistrer(p, CIP1, TA, 'valeur', pa); rep = await C.saisirEtEnregistrer(p, CIP1, TB, 'valeur', pa);
    rep = await C.saisirEtEnregistrer(p, CIP1, TB, 'taux', 80); m = await message(p); s = parts(await C.netServeur(sess, v));
    await rail('références plus basses, part client');
    const chacun = Math.round(pa * 2 * 0.8);
    ok('Références à 60 % du prix, deux fois 80 % : aucun avertissement, chacune paie ' + n0(chacun), m.nature === 'ok' && Math.abs(s[cA] - chacun - a2) <= 1 && Math.abs(s[cB] - chacun - r2) <= 1, JSON.stringify(m) + JSON.stringify(s));
    /* B passe en premier sur son prix de reference : elle ne paie pas toute la ligne, A prend le reste ; les deux montants d'avant */
    k = await question(TB); const resteA = Math.min(chacun, T1 - pa * 2);
    ok('B à 100 % avec un prix de référence : « 100 % de son prix de référence, soit ' + n0(pa * 2) + ' (' + n0(chacun) + ' avant) », A au montant exact', k.m.nature === 'question' && k.m.texte.includes('100 % de son prix de référence, soit ')
      && dit(k.m.texte, 'soit' + pa * 2 + '(' + chacun + 'avant)') && (resteA === chacun ? !k.m.texte.includes(TA) : dit(k.m.texte, 'paiera' + resteA + '(' + chacun + 'avant)')), JSON.stringify(k.m));
    await p.keyboard.press('Escape'); await p.waitForTimeout(500);
    /* montants indisponibles : la question n'annonce pas « 100 % de cette ligne » avec un prix de reference plus bas */
    await p.route((u) => /\/parts$/.test(u.pathname), (r) => r.abort()); await C.saisirCellule(p, CIP1, TB, 'taux', 100); await p.waitForTimeout(600); m = await message(p);
    ok('Montants indisponibles : la question dit « 100 % de son prix de référence »', m.nature === 'question' && m.texte.includes('100 % de son prix de référence') && !m.texte.includes('cette ligne'), JSON.stringify(m));
    await p.keyboard.press('Escape'); await p.unrouteAll({ behavior: 'ignoreErrors' }).catch(() => {}); await p.waitForTimeout(500);
    await C.saisirEtEnregistrer(p, CIP1, TA, 'valeur', P1.pu); await C.saisirEtEnregistrer(p, CIP1, TB, 'valeur', P1.pu);
    rep = await C.saisirEtEnregistrer(p, CIP1, TB, 'taux', 90); m = await message(p);
    ok('Retour au prix de vente, B à 90 % : l\'avertissement revient', m.nature === 'attention', JSON.stringify(m));
    /* 6. cloture : message = base = ticket */
    const st = [A.stock(P1), A.stock(P2)];
    const fin = await L.terminerVente(p, false);
    const enBase = {}; A.lignesTp(v).split(' ; ').forEach((x) => { const c = x.split('/'); enBase[c[0]] = Number(c[2]); });
    ok('Clôture : parts en base = message (B ' + r1 + ' sur la ligne)', fin.http === 200 && fin.success === true && enBase[TA] === s0[cA] && enBase[TB] === s0[cB], A.lignesTp(v));
    const t = C.lireTicket((await C.apercuTicket(p, v)).tickets[0]), ar = t.articles.filter((x) => x.montant === T1)[0] || { credits: [] };
    const pb = (ar.credits.filter((c) => c.nom === TB)[0] || {}).part;
    ok('Ticket : B = ' + r1 + ' sous la ligne, récapitulatif = base', pb === r1 && C.chiffres(t.paires[TA]) === enBase[TA] && C.chiffres(t.paires[TB]) === enBase[TB], JSON.stringify(ar.credits.map((c) => c.texte)) + JSON.stringify(t.paires));
    ok('Bilan : stock -2 et -1, un seul mouvement de caisse', A.stock(P1) === st[0] - 2 && A.stock(P2) === st[1] - 1 && L.mouvements(v).split(' ; ').length === 1, A.stock(P1) + '/' + A.stock(P2));
    ok('Aucune erreur JavaScript', sess.erreurs.length === 0, sess.erreurs.join(' | '));
  } catch (e) {
    ok('Parcours sans exception', false, e.stack + ' ' + sess.erreurs.join(' | '));
  } finally {
    C.noterVente(await C.venteCourante(p).catch(() => null));
    C.retirerReferences();
    await sess.b.close();
    C.nettoyer();
    process.exit(A.bilan() ? 1 : 0);
  }
})();
