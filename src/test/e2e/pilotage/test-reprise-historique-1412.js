/* PLAN DU 14/12, POINT 10 : REPRISE DE L'HISTORIQUE D'UN AUTRE LOGICIEL (volet manuel, decisions du 15/12).
 *
 * Menu « Reprise de l'historique » (ANALYSE DE GESTION) : un mois, CA TTC et achats TTC obligatoires, CA HT et nombre
 * de ventes facultatifs (jamais bloquants). Les mois repris s'ajoutent au pilotage (onglet Achats / Ventes), marques
 * « repris » ; le mois du basculement (premier mois de ventes Prestige) s'additionne aux ventes Prestige
 * (« repris + Prestige »). Un mois futur ou posterieur au basculement est refuse.
 *
 * Par l'ecran (souris et clavier), compte admin :
 *  1. le menu existe et s'ouvre, a 1280 x 600 le bouton Enregistrer est visible sans defilement ;
 *  2. saisie de trois mois aux montants differents (un de l'an dernier avec CA HT et nombre de ventes, un autre de
 *     l'an dernier sans eux, un de l'annee en cours) et du mois du basculement ; confirmation dans le bouton ;
 *  3. rapprochement ligne par ligne : saisie = grille de l'ecran = base = pilotage (trimestre du mois : avant + saisie,
 *     tous les autres trimestres inchanges) = cellule du pilotage a l'ecran, avec sa mention « repris » ;
 *  4. tuile « Ventes <annee> (cumul) » = avant + mois repris de l'annee en cours ;
 *  5. refus : mois futur, mois posterieur au basculement, montant negatif, CA TTC vide ; rien d'ecrit ;
 *  6. modification d'un mois : une seule ligne, nouveaux montants, auteur de la modification ; pilotage a jour ;
 *  7. retrait d'un mois (confirmation dans l'icone) : ligne retiree, pilotage revenu a l'avant ;
 *  8. bilan : exactement les lignes attendues dans t_historique_externe, aucune vente, aucun mouvement de stock ;
 *     sans le droit du menu, l'API refuse la lecture et l'ecriture ; aucune fenetre surgissante, aucune erreur JS.
 * Les mois utilises doivent etre libres au depart ; le test retire tout ce qu'il a ecrit.
 */
const A = require('../audits/commun');
const vues = require('../outils/vues');
const privilegeEssai = require('../support/privilege-essai');
const ENV_E2E = require('../outils/poste');
const { ok, q, exec } = A;

const TABLE_OK = () => q("SELECT COUNT(*) FROM information_schema.TABLES WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 't_historique_externe'") === '1';
const AN = Number(q('SELECT YEAR(CURDATE())'));
const MOIS_COURANT = q("SELECT DATE_FORMAT(CURDATE(), '%Y-%m')");
const BASC = q("SELECT DATE_FORMAT(MIN(dt_UPDATED), '%Y-%m') FROM t_preenregistrement WHERE str_STATUT = 'is_Closed'");
const LIBELLES = ['Janvier', 'Février', 'Mars', 'Avril', 'Mai', 'Juin', 'Juillet', 'Août', 'Septembre', 'Octobre', 'Novembre', 'Décembre'];
const suivant = (m) => { const [a, n] = m.split('-').map(Number); return n === 12 ? `${a + 1}-01` : `${a}-${String(n + 1).padStart(2, '0')}`; };

/* jeux d'essai : montants differents, un mois sans les champs facultatifs */
const CAS = [
  { mois: `${AN - 1}-03`, caTtc: 12345678, achatsTtc: 8765432, caHt: 11800000, nbVentes: 4321 },
  { mois: `${AN - 1}-07`, caTtc: 9900015, achatsTtc: 10200300, caHt: null, nbVentes: null },
  { mois: `${AN}-02`, caTtc: 7000050, achatsTtc: 5500000, caHt: 6650000, nbVentes: null },
  { mois: BASC, caTtc: 3210005, achatsTtc: 1000000, caHt: null, nbVentes: 812 }
];
const ecrits = new Set();
const ligneBase = (m) => q(`SELECT CONCAT_WS('|', ca_ttc, achats_ttc, IFNULL(ca_ht, 'vide'), IFNULL(nb_ventes, 'vide'), source, IFNULL(lg_USER_ID, ''), IFNULL(modifie_par, ''))
  FROM t_historique_externe WHERE mois = '${m}'`);
const trimestre = (m) => Math.floor((Number(m.slice(5, 7)) - 1) / 3);

async function pilotage(api) {
  const r = await api('GET', '../api/v1/pilotage/onglet/achatsventes?decoupage=trimestre');
  return r;
}
const cellule = (r, an, p, quoi) => { const l = (r.lignes || [])[p]; return l ? Number(l['an' + an + '_' + quoi] || 0) : NaN; };

async function ouvrir(p) {
  await vues.ouvrirMenu(p, 'ANALYSE DE GESTION', "Reprise de l'historique");
  await p.waitForFunction(() => { const e = Ext.ComponentQuery.query('reprisehistorique')[0]; return e && e.isVisible(true) && !e.down('#grille').getStore().isLoading(); }, null, { timeout: 30000 });
  await p.waitForTimeout(800);
}
const message = (p) => p.evaluate(() => { const c = Ext.ComponentQuery.query('reprisehistorique #message')[0]; return c && c.getEl() ? c.getEl().dom.textContent.trim() : ''; });

async function saisirMois(p, c) {
  await vues.choisir(p, 'reprisehistorique #annee', String(Number(c.mois.slice(0, 4))));
  await vues.choisir(p, 'reprisehistorique #mois', LIBELLES[Number(c.mois.slice(5, 7)) - 1]);
  for (const [champ, v] of [['caTtc', c.caTtc], ['achatsTtc', c.achatsTtc], ['caHt', c.caHt], ['nbVentes', c.nbVentes]]) {
    if (v === null || v === undefined) {
      /* champ laisse vide : effacer ce qu'il contient, comme l'utilisateur */
      await vues.cliquer(p, 'reprisehistorique #' + champ);
      await p.keyboard.press('Control+A');
      await p.keyboard.press('Delete');
      await p.keyboard.press('Tab');
    } else {
      await vues.saisir(p, 'reprisehistorique #' + champ, String(v));
    }
  }
}
/* Enregistrer : premier clic arme le bouton (« Confirmer ? »), second clic enregistre ; reponse du serveur attendue */
async function enregistrer(p) {
  await vues.cliquer(p, 'reprisehistorique #btnEnregistrer');
  await p.waitForTimeout(600);
  const arme = await p.evaluate(() => Ext.ComponentQuery.query('reprisehistorique #btnEnregistrer')[0].getText());
  const rep = p.waitForResponse((x) => /\/reprise-historique/.test(x.url()) && x.request().method() === 'POST', { timeout: 20000 }).catch(() => null);
  await vues.cliquer(p, 'reprisehistorique #btnEnregistrer');
  const r = await rep;
  const corps = r ? await r.json().catch(() => ({})) : null;
  await p.waitForFunction(() => !Ext.ComponentQuery.query('reprisehistorique #grille')[0].getStore().isLoading(), null, { timeout: 20000 }).catch(() => {});
  await p.waitForTimeout(800);
  return { arme, corps };
}
const grille = (p) => p.evaluate(() => Ext.ComponentQuery.query('reprisehistorique #grille')[0].getStore().getRange().map((r) => r.data));

(async () => {
  let sess;
  const droit = privilegeEssai(q, exec, ENV_E2E.LOGIN, 'P_SM_REPRISE_HISTORIQUE');
  try {
    droit.remettre();
    const pc = (n, c, d) => { ok(n, c, d); return !!c; };
    const pre = [
      pc('Précondition : table t_historique_externe présente (migration du point 10)', TABLE_OK()),
      pc('Précondition : premier mois de ventes Prestige connu, après février de l\'année en cours', !!BASC && BASC > `${AN}-02` && BASC <= MOIS_COURANT, BASC),
      pc('Précondition : les mois du test sont libres (sinon arrêt : un mois déjà repris n\'est jamais écrasé ni retiré)',
        TABLE_OK() && q(`SELECT COUNT(*) FROM t_historique_externe WHERE mois IN (${CAS.map((c) => `'${c.mois}'`).concat([`'${AN - 2}-08'`]).join(',')})`) === '0')];
    /* retour Codex du 15/12 (reproduit) : sans arret, un mois deja present etait ecrase par la saisie puis supprime par
       le nettoyage. Precondition en echec : rien n'est ecrit, rien n'est retire. */
    if (pre.some((x) => !x)) { throw new Error('PRECONDITION'); }
    const ventesAvant = q('SELECT COUNT(*) FROM t_preenregistrement'), mvtAvant = q('SELECT COUNT(*) FROM hmvtproduit');
    const lignesAvant = TABLE_OK() ? Number(q('SELECT COUNT(*) FROM t_historique_externe')) : 0;

    sess = await A.connecter();
    const { p, api } = sess;
    const dialogues = [];
    p.on('dialog', (d) => { dialogues.push(d.message()); d.dismiss().catch(() => {}); });
    await p.waitForFunction(() => { const n = Ext.ComponentQuery.query('navigation')[0]; return n && n.getStore().getRootNode().childNodes.length > 0 && !n.getStore().isLoading(); }, null, { timeout: 120000 });
    const avant = await pilotage(api);
    ok('Pilotage Achats / Ventes lisible avant la reprise', Array.isArray(avant.lignes) && avant.lignes.length === 4, JSON.stringify(avant).slice(0, 200));

    /* 1. menu et ergonomie */
    await p.setViewportSize({ width: 1280, height: 600 });
    await ouvrir(p);
    const bouton = await p.evaluate(() => { const b = Ext.ComponentQuery.query('reprisehistorique #btnEnregistrer')[0]; if (!b || !b.getEl()) { return null; } const r = b.getEl().dom.getBoundingClientRect(); return { bas: r.bottom, droite: r.right }; });
    ok('1. Menu « Reprise de l\'historique » ouvert ; à 1280 × 600, « Enregistrer » visible sans défilement', !!bouton && bouton.bas <= 600 && bouton.droite <= 1280, JSON.stringify(bouton));
    ok('1. L\'écran annonce le premier mois de ventes dans Prestige', new RegExp(LIBELLES[Number(BASC.slice(5, 7)) - 1] + '\\s+' + BASC.slice(0, 4), 'i').test(await p.evaluate(() => { const c = Ext.ComponentQuery.query('reprisehistorique #basculement')[0]; return c && c.getEl() ? c.getEl().dom.textContent : ''; })));

    /* 2. saisies */
    for (const c of CAS) {
      await saisirMois(p, c);
      const r = await enregistrer(p);
      if (r.corps && r.corps.success) { ecrits.add(c.mois); }
      ok(`2. ${c.mois} : confirmation dans le bouton, puis enregistré`, /Confirmer/i.test(r.arme) && r.corps && r.corps.success === true, r.arme + ' | ' + JSON.stringify(r.corps));
      const restes = await p.evaluate(() => ['caTtc', 'achatsTtc', 'caHt', 'nbVentes'].map((id) => Ext.ComponentQuery.query('reprisehistorique #' + id)[0].getRawValue()).join(''));
      ok(`2. ${c.mois} : après l'enregistrement, les montants sont vidés (rien ne se reporte au mois suivant)`, restes === '', restes);
    }

    /* 3. rapprochement : saisie = grille = base */
    const g = await grille(p);
    for (const c of CAS) {
      const l = g.find((x) => x.mois === c.mois) || {};
      const b = ligneBase(c.mois).split('|');
      const attendu = [c.caTtc, c.achatsTtc, c.caHt === null ? 'vide' : c.caHt, c.nbVentes === null ? 'vide' : c.nbVentes].map(String);
      ok(`3. ${c.mois} : base = saisie (CA TTC, achats TTC, CA HT, ventes ; facultatifs vides), source SAISIE, auteur posé`,
        JSON.stringify(b.slice(0, 4)) === JSON.stringify(attendu) && b[4] === 'SAISIE' && b[5] === A.ADMIN, b.join('|'));
      ok(`3. ${c.mois} : grille de l'écran = base`, Number(l.caTtc) === c.caTtc && Number(l.achatsTtc) === c.achatsTtc
        && (c.caHt === null ? l.caHt === null || l.caHt === undefined || l.caHt === '' : Number(l.caHt) === c.caHt)
        && (c.nbVentes === null ? l.nbVentes === null || l.nbVentes === undefined || l.nbVentes === '' : Number(l.nbVentes) === c.nbVentes), JSON.stringify(l));
    }

    /* 3. pilotage : trimestre du mois = avant + saisie ; les autres inchanges */
    const apres = await pilotage(api);
    const ajout = {};
    for (const c of CAS) {
      const k = Number(c.mois.slice(0, 4)) + '/' + trimestre(c.mois);
      ajout[k] = ajout[k] || { ca: 0, achat: 0, n: 0, mixte: false };
      ajout[k].ca += c.caTtc; ajout[k].achat += c.achatsTtc; ajout[k].n++; ajout[k].mixte = ajout[k].mixte || c.mois === BASC;
    }
    let ecarts = [];
    for (const an of (avant.annees || [])) {
      for (let t = 0; t < 4; t++) {
        const a = ajout[an + '/' + t] || { ca: 0, achat: 0, n: 0 };
        const caOk = cellule(apres, an, t, 'ca') === cellule(avant, an, t, 'ca') + a.ca;
        const achatOk = cellule(apres, an, t, 'achat') === cellule(avant, an, t, 'achat') + a.achat;
        const reprisOk = cellule(apres, an, t, 'repris') === a.n;
        if (!caOk || !achatOk || !reprisOk) { ecarts.push(`${an} T${t + 1} ca ${cellule(avant, an, t, 'ca')}->${cellule(apres, an, t, 'ca')} achat ${cellule(avant, an, t, 'achat')}->${cellule(apres, an, t, 'achat')} repris ${cellule(apres, an, t, 'repris')}`); }
      }
    }
    ok('3. Pilotage : chaque trimestre = avant + mois repris (CA et achats), nombre de mois repris exact, autres trimestres inchangés', ecarts.length === 0 && (avant.annees || []).length === 3, ecarts.join(' ; '));
    const tBasc = trimestre(BASC), anBasc = Number(BASC.slice(0, 4));
    ok('3. Mois du basculement additionné et signalé « repris + Prestige »', cellule(apres, anBasc, tBasc, 'mixte') === 1, JSON.stringify((apres.lignes || [])[tBasc]).slice(0, 300));

    /* 4. tuile du cumul de l'annee en cours */
    const tuile = (r, cle) => Number(((r.tuiles || []).find((x) => x.cle === cle) || {}).valeur);
    const reprisAnnee = CAS.filter((c) => c.mois.startsWith(AN + '-')).reduce((s, c) => s + c.caTtc, 0);
    ok('4. Tuile « Ventes (cumul) » = avant + mois repris de l\'année', tuile(apres, 'ca') === tuile(avant, 'ca') + reprisAnnee, tuile(avant, 'ca') + ' -> ' + tuile(apres, 'ca') + ' (+' + reprisAnnee + ')');

    /* 3. cellule du pilotage a l'ecran, avec sa mention */
    await p.evaluate(() => testextjs.app.getController('App').onRedirectTo('pilotage', {}));
    await p.waitForFunction(() => Ext.ComponentQuery.query('pilotage #onglets').length > 0, null, { timeout: 60000 });
    await p.waitForFunction(() => { const z = Ext.ComponentQuery.query('pilotage #barrePeriode #zoneProgression')[0]; return !z || z.isHidden(); }, null, { timeout: 300000 });
    await p.evaluate(() => { const o = Ext.ComponentQuery.query('pilotage #onglets')[0]; const t = o.items.findBy((x) => x.cle === 'achatsventes' || /Achats \/ Ventes/.test(x.title || '')); o.setActiveTab(t); });
    await p.waitForFunction(() => { const gr = Ext.ComponentQuery.query('pilotage #detail-achatsventes')[0]; return gr && gr.getStore().getCount() === 4; }, null, { timeout: 120000 });
    await p.waitForTimeout(1500);
    const c0 = CAS[0], an0 = Number(c0.mois.slice(0, 4)), t0 = trimestre(c0.mois);
    const texteCellule = await p.evaluate(([an, t]) => { const gr = Ext.ComponentQuery.query('pilotage #detail-achatsventes')[0];
      const col = gr.headerCt.getGridColumns().filter((x) => x.dataIndex === 'an' + an + '_ca')[0]; const n = gr.getView().getCell(gr.getStore().getAt(t), col);
      return n ? n.dom.querySelector('b').textContent + ' | ' + n.dom.textContent : ''; }, [an0, t0]);
    const enChiffres = Number(String(texteCellule).split('|')[0].replace(/\D/g, ''));
    ok(`3. Écran du pilotage : cellule ${an0} T${t0 + 1} = pilotage serveur, mention « repris »`, enChiffres === cellule(apres, an0, t0, 'ca') && /repris/i.test(texteCellule), texteCellule);
    const texteBasc = await p.evaluate(([an, t]) => { const gr = Ext.ComponentQuery.query('pilotage #detail-achatsventes')[0];
      const col = gr.headerCt.getGridColumns().filter((x) => x.dataIndex === 'an' + an + '_ca')[0]; const n = gr.getView().getCell(gr.getStore().getAt(t), col);
      return n ? n.dom.textContent : ''; }, [anBasc, tBasc]);
    ok('3. Écran du pilotage : trimestre du basculement marqué « repris + Prestige »', /repris \+ Prestige/i.test(texteBasc), texteBasc);

    /* 5. refus */
    await ouvrir(p);
    const futur = suivant(MOIS_COURANT), apresBasc = suivant(BASC);
    const refus = [
      ['mois futur', { mois: futur, caTtc: 1000, achatsTtc: 1000 }, /futur|à venir/i],
      ['mois postérieur au basculement', { mois: apresBasc, caTtc: 1000, achatsTtc: 1000 }, /Prestige|basculement/i],
      ['montant négatif', { mois: `${AN - 2}-05`, caTtc: -5, achatsTtc: 1000 }, /négatif|invalide/i],
      ['CA TTC vide', { mois: `${AN - 2}-06`, caTtc: null, achatsTtc: 1000 }, /CA TTC|obligatoire/i],
      /* retour Codex du 15/12 : formats stricts (mois AAAA-MM, montants entiers en chiffres) */
      ['mois au format étendu', { mois: `+0${AN - 2}-05`, caTtc: 1000, achatsTtc: 1000 }, /Mois invalide/i],
      ['montant décimal arrondi', { mois: `${AN - 2}-05`, caTtc: '1000.00000000000000001', achatsTtc: 1000 }, /entiers/i],
      ['montant en notation scientifique', { mois: `${AN - 2}-05`, caTtc: '1e3', achatsTtc: 1000 }, /entiers/i]
    ];
    for (const [nom, c, motif] of refus) {
      const r = await api('POST', '../api/v1/reprise-historique', c);
      const n = TABLE_OK() ? q(`SELECT COUNT(*) FROM t_historique_externe WHERE mois IN ('${c.mois}', '${String(c.mois).replace(/^\+0/, '')}')`) : '0';
      ok(`5. Refus : ${nom} (message explicite, rien d'écrit)`, r.success === false && motif.test(r.message || '') && n === '0', JSON.stringify(r).slice(0, 200));
    }
    /* refus a l'ecran : le message s'affiche dans la page, sans fenetre */
    await saisirMois(p, { mois: apresBasc, caTtc: 1000, achatsTtc: 1000 });
    await enregistrer(p);
    ok('5. Refus à l\'écran : message dans la page, aucune fenêtre', /Prestige|basculement/i.test(await message(p)) && (await p.evaluate(() => Ext.ComponentQuery.query('messagebox{isVisible()}').length)) === 0, await message(p));

    /* 6. modification d'un mois : clic sur sa ligne, nouveaux montants */
    const c1 = CAS[1];
    await p.evaluate((m) => { const gr = Ext.ComponentQuery.query('reprisehistorique #grille')[0]; const r = gr.getStore().findRecord('mois', m); gr.getView().getNode(r).scrollIntoView(); }, c1.mois);
    const idLigne = await p.evaluate((m) => { const gr = Ext.ComponentQuery.query('reprisehistorique #grille')[0]; const r = gr.getStore().findRecord('mois', m); return gr.getView().getNode(r).id; }, c1.mois);
    await p.click('#' + idLigne + ' td:first-child');
    await p.waitForTimeout(600);
    const charge = await p.evaluate(() => { const e = Ext.ComponentQuery.query('reprisehistorique')[0]; return [e.down('#annee').getValue(), e.down('#mois').getValue(), e.down('#caTtc').getValue()]; });
    ok('6. Clic sur une ligne : le mois et ses montants reviennent dans la saisie', Number(charge[0]) === Number(c1.mois.slice(0, 4)) && Number(charge[1]) === Number(c1.mois.slice(5, 7)) && Number(charge[2]) === c1.caTtc, JSON.stringify(charge));
    const modifie = { mois: c1.mois, caTtc: 9900020, achatsTtc: 10000000, caHt: 9400000, nbVentes: 3000 };
    await saisirMois(p, modifie);
    const rm = await enregistrer(p);
    const bm = ligneBase(c1.mois).split('|');
    ok('6. Modification : une seule ligne, nouveaux montants, auteur de la modification posé', rm.corps && rm.corps.success === true
      && q(`SELECT COUNT(*) FROM t_historique_externe WHERE mois = '${c1.mois}'`) === '1' && bm[0] === '9900020' && bm[1] === '10000000' && bm[2] === '9400000' && bm[3] === '3000' && bm[6] === A.ADMIN, bm.join('|'));
    const apresModif = await pilotage(api);
    const an1 = Number(c1.mois.slice(0, 4)), t1 = trimestre(c1.mois);
    ok('6. Pilotage à jour après la modification', cellule(apresModif, an1, t1, 'ca') === cellule(apres, an1, t1, 'ca') - c1.caTtc + modifie.caTtc
      && cellule(apresModif, an1, t1, 'achat') === cellule(apres, an1, t1, 'achat') - c1.achatsTtc + modifie.achatsTtc, cellule(apres, an1, t1, 'ca') + ' -> ' + cellule(apresModif, an1, t1, 'ca'));

    /* 7. retrait d'un mois : confirmation dans l'icone */
    const c2 = CAS[2], an2 = Number(c2.mois.slice(0, 4)), t2 = trimestre(c2.mois);
    const sel = await p.evaluate((m) => { const gr = Ext.ComponentQuery.query('reprisehistorique #grille')[0]; const r = gr.getStore().findRecord('mois', m); const n = gr.getView().getNode(r); const i = n.querySelector('img[data-qtip="Retirer ce mois"]'); return i ? '#' + n.id + ' img[data-qtip="Retirer ce mois"]' : null; }, c2.mois);
    ok('7. Icône « Retirer » sur la ligne', !!sel);
    if (sel) {
      await p.click(sel);
      await p.waitForTimeout(600);
      const arme = await p.evaluate(() => document.body.textContent.indexOf('Confirmer ?') >= 0);
      const rep = p.waitForResponse((x) => /\/reprise-historique\//.test(x.url()) && x.request().method() === 'DELETE', { timeout: 20000 }).catch(() => null);
      await p.locator('text=Confirmer ?').filter({ visible: true }).first().click();
      const rr = await rep;
      const corps = rr ? await rr.json().catch(() => ({})) : {};
      await p.waitForTimeout(1200);
      if (corps.success) { ecrits.delete(c2.mois); }
      ok('7. Retrait : confirmation dans l\'icône, ligne retirée en base et à l\'écran', arme && corps.success === true && q(`SELECT COUNT(*) FROM t_historique_externe WHERE mois = '${c2.mois}'`) === '0'
        && !(await grille(p)).some((x) => x.mois === c2.mois), JSON.stringify(corps));
      const apresRetrait = await pilotage(api);
      ok('7. Pilotage revenu à l\'avant pour ce trimestre (hors autres mois repris)', cellule(apresRetrait, an2, t2, 'ca') === cellule(apres, an2, t2, 'ca') - c2.caTtc
        && cellule(apresRetrait, an2, t2, 'repris') === cellule(apres, an2, t2, 'repris') - 1, cellule(apres, an2, t2, 'ca') + ' -> ' + cellule(apresRetrait, an2, t2, 'ca'));
    }

    /* 8. bilan */
    ok('8. Bilan : exactement les lignes attendues dans t_historique_externe (3 mois restants)', TABLE_OK() && Number(q('SELECT COUNT(*) FROM t_historique_externe')) === lignesAvant + 3, TABLE_OK() ? q('SELECT COUNT(*) FROM t_historique_externe') : 'table absente');
    ok('8. Bilan : aucune vente ni aucun mouvement de stock créé', q('SELECT COUNT(*) FROM t_preenregistrement') === ventesAvant && q('SELECT COUNT(*) FROM hmvtproduit') === mvtAvant);
    /* les droits sont lus a la connexion : une seconde session ouverte apres le retrait du droit */
    droit.retirer();
    const sans = await A.connecter();
    const lecture = await sans.api('GET', '../api/v1/reprise-historique');
    const ecriture = await sans.api('POST', '../api/v1/reprise-historique', { mois: `${AN - 2}-08`, caTtc: 10, achatsTtc: 10 });
    const menuVisible = await sans.p.evaluate(() => { let t = false; const n = Ext.ComponentQuery.query('navigation')[0]; if (n) { n.getStore().getRootNode().cascadeBy((x) => { if (x.get('id') === 'reprisehistorique') { t = true; } }); } return t; }).catch(() => null);
    await sans.b.close().catch(() => {});
    droit.remettre();
    ok('8. Sans le droit du menu : menu absent, lecture et écriture refusées, rien d\'écrit', menuVisible === false && lecture.success === false && ecriture.success === false
      && (!TABLE_OK() || q(`SELECT COUNT(*) FROM t_historique_externe WHERE mois = '${AN - 2}-08'`) === '0'), JSON.stringify([lecture, ecriture]).slice(0, 200));
    ok('Aucune fenêtre surgissante du navigateur', dialogues.length === 0, dialogues.join(' | '));
    ok('Aucune erreur JavaScript', sess.erreurs.length === 0, sess.erreurs.join(' | '));
  } catch (e) {
    if (e.message !== 'PRECONDITION') { ok('Déroulé sans exception', false, e.stack || String(e)); }
  } finally {
    droit.remettre();
    /* retrait par la route de l'ecran : le serveur oublie aussi ses chiffres deja calcules du pilotage */
    if (sess) {
      for (const m of [...ecrits]) {
        const r = await sess.api('DELETE', '../api/v1/reprise-historique/' + m).catch(() => ({}));
        if (r.success) { ecrits.delete(m); }
      }
      await sess.b.close().catch(() => {});
    }
    if (TABLE_OK() && ecrits.size) { exec(`DELETE FROM t_historique_externe WHERE mois IN (${[...ecrits].map((m) => `'${m}'`).join(',')})`); }
    ok('Jeu d\'essai retiré (mois écrits par le test)', !TABLE_OK() || ecrits.size === 0);
    process.exit(A.bilan() ? 1 : 0);
  }
})();
