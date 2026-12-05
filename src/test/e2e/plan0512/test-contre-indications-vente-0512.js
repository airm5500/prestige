/* CONTRE-INDICATIONS DU DOSSIER CLIENT A LA VENTE (demande du 05/12/2026, docs/notices/CONTRE_INDICATIONS_VENTE.md).
 *
 * Joue l'ecran de vente comme la caissiere (articles tapes, client associe par « ASSOCIER UN CLIENT », « TERMINER LA
 * VENTE », clics dans le bandeau) et controle tout ce que la fonction laisse :
 *   - client d'essai (ZZAUDIT) avec PLUSIEURS terrains : ulcere, HTA, allergie a la penicilline, diabete ;
 *     articles : ibuprofene (x2), amoxicilline, Celestene buvable, un article neutre ;
 *   - MODE A : vente sans client -> aucun bandeau, cloture ; vente avec le client (associe APRES les lignes) -> bandeau
 *     des 4 alertes attendues (ibuprofene x ulcere et x HTA, amoxicilline x allergie, Celestene x diabete), aucun bouton,
 *     cloture acceptee, AUCUNE trace ;
 *   - MODE B : client associe AVANT les lignes ; « TERMINER » refuse a l'ecran (aucune requete, la vente reste
 *     ouverte) ; le serveur refuse aussi (codeError CONTRE_INDICATION) ; double-clic sur « Passer outre » : rien
 *     (garde de 400 ms) ; « Passer outre » puis « Vendre quand même ? » : une trace (vente, client, produit, regle,
 *     utilisateur) ; encore bloque tant que l'amoxicilline n'est pas leve ; puis cloture ;
 *   - MODE B sans client : rien, cloture ;
 *   - RAPPROCHEMENT : bandeau (lignes) = reponse du serveur = regles en base = traces ;
 *   - BILAN : exactement une trace par levee, aucune en mode A ni sans client ; ventes cloturees une fois ;
 *   - interactions entre produits : KEY_INTERACTIONS_VENTE = 1 (migration V8.2.8), appel du bandeau sans erreur ;
 *   - ERGONOMIE de l'ecran entier avec le bandeau affiche a 1280x600, 1366x768, 1920x1080 : bandeau et « Passer
 *     outre » visibles et non recouverts, derniere ligne atteinte a la molette, « TERMINER LA VENTE » visible et non
 *     recouvert ;
 *   - MENU « Contre-indications » : liste des 8 regles livrees, regle d'essai creee puis desactivee (confirmation dans
 *     le bouton), apercu des produits vises = base ; boutons du bas visibles aux trois tailles.
 * Jeu d'essai retire a la fin (ventes, client, traces, regle d'essai, parametres).
 *   BASE=http://localhost:15090/prestige node src/test/e2e/plan0512/test-contre-indications-vente-0512.js
 */
const A = require('../audits/commun');
const L = require('../ligne-comptant/commun');
const { ok, q, exec } = A;
const vues = L.vues;
const BOUTON_CLIENT = 'doventemanager #contenu #btnClientComptant';
const BANDEAU = 'doventemanager #bandeauContreIndications';
const TERMINER = 'doventemanager #contenu [xtype=toolbar] #btnCloture';

const cliquable = (p, requete) => p.evaluate((r) => {
  const c = Ext.ComponentQuery.query(r).find((x) => x.isVisible(true));
  if (!c) { return { present: false }; }
  const b = c.el.dom.getBoundingClientRect();
  const e = document.elementFromPoint(b.left + b.width / 2, b.top + Math.min(b.height / 2, 10));
  return { present: true, dedans: b.left >= 0 && b.top >= 0 && b.right <= innerWidth && b.bottom <= innerHeight, recoit: !!e && c.el.dom.contains(e), b: [b.left, b.top, b.right, b.bottom].map(Math.round) };
}, requete);
/* element HTML du bandeau (bouton « Passer outre ») dans l'ecran et non recouvert */
const elementCliquable = (p, css) => p.evaluate((s) => {
  const el = document.querySelector(s);
  if (!el) { return { present: false }; }
  const b = el.getBoundingClientRect();
  const e = document.elementFromPoint(b.left + b.width / 2, b.top + b.height / 2);
  const qui = e ? (e.tagName + '#' + e.id + '.' + String(e.className).slice(0, 60)) : null;
  return { present: true, dedans: b.left >= 0 && b.top >= 0 && b.right <= innerWidth && b.bottom <= innerHeight, recoit: e === el || el.contains(e), qui, b: [b.left, b.top, b.right, b.bottom].map(Math.round) };
}, css);

function produitNomme(debut) {
  const id = q("SELECT f.lg_FAMILLE_ID FROM t_famille f WHERE f.str_STATUT = 'enable' AND f.str_NAME LIKE '" + debut + "%' LIMIT 1");
  if (!id) { throw new Error('Produit d essai absent : ' + debut); }
  const pr = A.produit(0, 50, " AND f.str_NAME LIKE '" + debut + "%' AND f.int_CIP REGEXP '^[0-9]{7}$'"
    + ' AND (SELECT COUNT(*) FROM t_famille x WHERE x.int_CIP = f.int_CIP) = 1'
    + ' AND NOT EXISTS (SELECT 1 FROM t_promotion_product pp WHERE pp.lg_FAMILLE_ID = f.lg_FAMILLE_ID)'
    + ' AND COALESCE(f.is_scheduled, 0) = 0');
  pr.nom = q("SELECT str_NAME FROM t_famille WHERE lg_FAMILLE_ID = '" + pr.id + "'");
  return pr;
}

async function ajouter(p, produit, qte) {
  await vues.cliquer(p, L.CHAMP_PRODUIT);
  await p.keyboard.press('Control+A');
  await p.keyboard.type(L.cip(produit), { delay: 30 });
  await p.locator('.x-boundlist-item:visible').filter({ hasText: L.cip(produit) }).first().click();
  await p.waitForFunction(() => { const f = Ext.ComponentQuery.query('doventemanager #contenu [xtype=fieldcontainer] #qtyField')[0]; return f && document.activeElement === f.inputEl.dom; }, null, { timeout: 15000 }).catch(() => {});
  await vues.cliquer(p, 'doventemanager #contenu [xtype=fieldcontainer] #qtyField');
  await p.keyboard.press('Control+A');
  await p.keyboard.type(String(qte), { delay: 30 });
  const rep = p.waitForResponse((r) => /\/vente\/add\/(vno|item)/.test(r.url()), { timeout: 60000 });
  await p.keyboard.press('Enter');
  await rep;
  await p.waitForTimeout(1500);
  for (let i = 0; i < 3 && await vues.texteMessage(p); i++) { await vues.repondre(p, 'ok').catch(() => {}); await p.waitForTimeout(400); }
}
async function associerClient(p, nom) {
  await vues.cliquer(p, BOUTON_CLIENT);
  await p.waitForFunction(() => Ext.ComponentQuery.query('clientLambda').some((w) => w.isVisible()), null, { timeout: 15000 });
  await p.waitForTimeout(700);
  await p.keyboard.type(nom, { delay: 40 });
  const ligne = p.locator('.x-window .x-grid-row').filter({ visible: true, hasText: nom }).first();
  await ligne.waitFor({ timeout: 20000 });
  const maj = p.waitForResponse((r) => /\/vente\/update\/client/.test(r.url()), { timeout: 30000 });
  const bandeau = p.waitForResponse((r) => /\/contre-indications\/vente\//.test(r.url()), { timeout: 30000 }).catch(() => null);
  await ligne.locator('img.x-action-col-icon').first().click();
  const r = await (await maj).json().catch(() => ({}));
  await bandeau;
  await p.waitForTimeout(800);
  return r;
}
async function saisirMontant(p) {
  const net = await p.evaluate(() => { const x = testextjs.app.getController('VenteCtr').getNetAmountToPay(); return x ? Number(x.montantNet) : 0; });
  for (let essai = 0; essai < 3; essai++) {
    await vues.cliquer(p, 'doventemanager #contenu #montantRecu');
    await p.keyboard.press('Control+A');
    await p.keyboard.type(String(net), { delay: 40 });
    await p.waitForTimeout(300);
    if (Number(String(await p.evaluate(() => Ext.ComponentQuery.query('doventemanager #contenu #montantRecu')[0].getValue())).replace(/\D/g, '')) === net) { break; }
  }
  await p.keyboard.press('Tab');
  await p.waitForTimeout(500);
  return net;
}
/* « TERMINER LA VENTE » ; rend la reponse du serveur, ou null si l'ecran n'a rien envoye (dans le delai) */
async function terminer(p, attendre) {
  const envoyees = [];
  const ecoute = (r) => { if (/\/vente\/cloturer\/vno/.test(r.url())) { envoyees.push(r); } };
  p.on('request', ecoute);
  const rep = p.waitForResponse((r) => /\/vente\/cloturer\/vno/.test(r.url()), { timeout: attendre || 120000 }).catch(() => null);
  await vues.cliquer(p, TERMINER);
  const r = await rep;
  p.off('request', ecoute);
  const corps = r ? await r.json().catch(() => ({})) : null;
  await p.waitForTimeout(1200);
  for (let i = 0; i < 3; i++) {
    const m = await vues.texteMessage(p);
    if (!m) { break; }
    await vues.repondre(p, /imprimer/i.test(m) ? 'no' : 'ok').catch(() => {});
    await p.waitForTimeout(500);
  }
  return { corps, envoyees: envoyees.length };
}
/* le bandeau tel qu'il est affiche : lignes (niveau, produit, terrain), boutons, visible */
const bandeau = (p) => p.evaluate((s) => {
  const c = Ext.ComponentQuery.query(s)[0];
  if (!c) { return { absent: true, visible: false, tete: '', lignes: [] }; }
  const lignes = Array.from(c.el.dom.querySelectorAll('.ci-ligne')).map((d) => ({
    niveau: (d.querySelector('.ci-niveau') || {}).textContent, nom: (d.querySelector('b') || {}).textContent,
    terrain: (d.querySelector('.ci-terrain') || {}).textContent, bouton: d.querySelector('button.ci-lever') ? d.querySelector('button.ci-lever').textContent : null,
    regle: d.querySelector('button.ci-lever') ? d.querySelector('button.ci-lever').getAttribute('data-regle') : null,
    levee: !!d.querySelector('.ci-levee'), attente: !!d.querySelector('.ci-attente') }));
  return { visible: c.isVisible(true), tete: (c.el.dom.querySelector('.ci-tete') || {}).textContent || '', lignes };
}, BANDEAU);
const etatVente = (id) => q(`SELECT CONCAT_WS('|', str_STATUT, IFNULL(lg_CLIENT_ID, 'NULL')) FROM t_preenregistrement WHERE lg_PREENREGISTREMENT_ID = '${id}'`);
const traces = (id) => q(`SELECT IFNULL(GROUP_CONCAT(CONCAT_WS('/', lg_CLIENT_ID, lg_FAMILLE_ID, lg_REGLE_ID, lg_USER_ID) ORDER BY lg_REGLE_ID SEPARATOR ' ; '), 'aucune') FROM t_contre_indication_levee WHERE lg_PREENREGISTREMENT_ID = '${id}'`);
const nbTraces = (id) => q(`SELECT COUNT(*) FROM t_contre_indication_levee WHERE lg_PREENREGISTREMENT_ID = '${id}'`);
const api = (p, url, corps) => p.evaluate(async ([u, c]) => { const r = await fetch(u, c ? { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(c) } : {});
  return r.json().catch(() => ({ statut: r.status })); }, [url, corps]);
/* alertes attendues, calculees en SQL a partir des regles en base (independamment du code) */
function attendues(produits, clientId) {
  const out = [];
  for (const pr of produits) {
    const ids = q(`SELECT IFNULL(GROUP_CONCAT(r.lg_REGLE_ID ORDER BY r.lg_REGLE_ID), '') FROM t_contre_indication_regle r JOIN t_client_terrain ct ON ct.lg_TERRAIN_ID = r.lg_TERRAIN_ID AND ct.lg_CLIENT_ID = '${clientId}' WHERE r.bool_ACTIF = 1`)
      .split(',').filter(Boolean);
    for (const id of ids) {
      const [cible, exclure, gravite] = q(`SELECT CONCAT_WS('#', str_CIBLE, IFNULL(str_EXCLURE, ''), int_GRAVITE) FROM t_contre_indication_regle WHERE lg_REGLE_ID = '${id}'`).split('#');
      const nom = ' ' + pr.nom.normalize('NFD').replace(/[̀-ͯ]/g, '').toUpperCase().replace(/[^A-Z0-9]+/g, ' ').trim() + ' ';
      const norm = (x) => x.normalize('NFD').replace(/[̀-ͯ]/g, '').toUpperCase().replace(/[^A-Z0-9]+/g, ' ').trim();
      const exclu = exclure.split(',').map(norm).filter(Boolean).some((x) => nom.indexOf(' ' + x + ' ') >= 0);
      const vise = cible.split(',').map(norm).filter(Boolean).some((x) => new RegExp(' ' + x.replace(/[.*+?^${}()|[\]\\]/g, '\\$&') + '[A-Z0-9]* ').test(nom));
      if (vise && !exclu) { out.push({ produit: pr.id, regle: id, gravite: Number(gravite) }); }
    }
  }
  return out;
}

(async () => {
  let sess = null;
  let clientId = null, regleEssai = null;
  try {
    A.ouvrirCaisse();
    A.parametre('VENTE_EFFET_CHARGEMENT', 'mieux');
    A.parametre('KEY_CONTRE_INDICATION_MODE', 'A');
    ok('Paramètre : alerte d\'interactions entre produits activée (KEY_INTERACTIONS_VENTE = 1)', q("SELECT str_VALUE FROM t_parameters WHERE str_KEY = 'KEY_INTERACTIONS_VENTE'") === '1');
    ok('Paramètre : mode par défaut des contre-indications = A (livré par la migration)', q("SELECT COUNT(*) FROM flyway_schema_history WHERE version = '8.2.8' AND success = 1") === '1');
    const IBU = produitNomme('IBUPROFENE BIOG 400MG CPR'), AUG = produitNomme('AMOXICILLINE CREAT 500MG GEL'), CEL = produitNomme('CELESTENE 0,05% SOL BUV'), NEUTRE = L.produitSimple(41);
    NEUTRE.nom = q("SELECT str_NAME FROM t_famille WHERE lg_FAMILLE_ID = '" + NEUTRE.id + "'");
    ok('Précondition : produits d\'essai trouvés', IBU.id && AUG.id && CEL.id && NEUTRE.id, [IBU.nom, AUG.nom, CEL.nom, NEUTRE.nom].join(' ; '));
    sess = await L.connecterEtOuvrirVente();
    const p = sess.p;
    /* messages flottants de l'ecran de vente (ils disparaissent seuls au bout de 4 s) : notes des leur apparition */
    await p.evaluate(() => { window.zzToasts = []; new MutationObserver((ms) => ms.forEach((m) => m.addedNodes.forEach((n) => {
      if (n.classList && n.classList.contains('vente-toast')) { window.zzToasts.push(n.textContent); } }))).observe(document.body, { childList: true }); });
    const suffixe = Date.now().toString().slice(-6);
    const NOM = 'ZZCI' + suffixe;
    const cree = await p.evaluate(async (a) => JSON.parse(await (await fetch('../api/v1/client/add/lambda', { method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ strFIRSTNAME: a.nom, strLASTNAME: a.prenom, strADRESSE: '0700' + a.s, lgTYPECLIENTID: '6' }) })).text()), { nom: NOM, prenom: A.MARQUE + 'DOSSIER', s: suffixe });
    clientId = cree.data && cree.data.lgCLIENTID;
    ok('Précondition : client d\'essai créé', !!clientId, JSON.stringify(cree).slice(0, 160));
    for (const t of ['TERRAIN_ULCERE', 'TERRAIN_HTA', 'TERRAIN_ALLERGIE_PENICILLINE', 'TERRAIN_DIABETE']) {
      exec(`INSERT INTO t_client_terrain (lg_CLIENT_ID, lg_TERRAIN_ID, dt_CREATED) VALUES ('${clientId}', '${t}', NOW())`);
    }
    const produits = [IBU, AUG, CEL, NEUTRE];
    const att = attendues(produits, clientId);
    ok('Règles en base : 4 alertes attendues pour ce dossier (ibuprofène × ulcère et HTA, amoxicilline × pénicilline, Célestène × diabète)',
      att.map((a) => a.regle).sort().join(',') === 'CI_AINS_HTA,CI_AINS_ULCERE,CI_CORTICOIDE_DIABETE,CI_PENICILLINE_ALLERGIE', JSON.stringify(att));
    /* sur l'ancien code, l'ecran n'a pas de bandeau : le test s'arrete ici en echec */
    const present = await bandeau(p);
    ok('Écran de vente : bandeau des contre-indications présent', !present.absent);
    if (present.absent) { throw new Error('écran de vente sans bandeau des contre-indications'); }

    /* ============ MODE A, vente sans client ============ */
    for (const [pr, n] of [[IBU, 2], [AUG, 1], [CEL, 1], [NEUTRE, 1]]) { await ajouter(p, pr, n); }
    const v1 = await L.venteCourante(p); L.noterVente(v1);
    let b = await bandeau(p);
    ok('Mode A, sans client : aucun bandeau de contre-indications', !b.visible && b.lignes.length === 0, JSON.stringify(b));
    await saisirMontant(p);
    let t = await terminer(p);
    ok('Mode A, sans client : vente terminée', t.corps && t.corps.success !== false && /is_Closed/.test(etatVente(v1)), etatVente(v1));
    ok('Bilan : aucune trace de levée (sans client)', nbTraces(v1) === '0');

    /* ============ MODE A, client associe apres les lignes ============ */
    await L.nouvelleVente(p);
    for (const [pr, n] of [[IBU, 2], [AUG, 1], [CEL, 1], [NEUTRE, 1]]) { await ajouter(p, pr, n); }
    const v2 = await L.venteCourante(p); L.noterVente(v2);
    b = await bandeau(p);
    ok('Mode A : rien avant l\'association du client', !b.visible, JSON.stringify(b).slice(0, 200));
    const rc = await associerClient(p, NOM);
    ok('Client associé par « ASSOCIER UN CLIENT »', rc.success === true && etatVente(v2).endsWith(clientId), etatVente(v2));
    b = await bandeau(p);
    const srv2 = await api(p, '../api/v1/contre-indications/vente/' + v2);
    const cle = (x) => x.produit + '|' + x.regle;
    ok('Mode A : bandeau affiché dès l\'association, 4 lignes', b.visible && b.lignes.length === 4, JSON.stringify(b));
    ok('Rapprochement : serveur = règles en base (produit × règle, gravité)', JSON.stringify((srv2.alertes || []).map((a) => cle({ produit: a.produitId, regle: a.regleId }) + '/' + a.gravite).sort())
      === JSON.stringify(att.map((a) => cle(a) + '/' + a.gravite).sort()), JSON.stringify(srv2).slice(0, 400));
    ok('Rapprochement : bandeau = serveur, ligne par ligne (produit, terrain, niveau), plus grave en tête',
      JSON.stringify(b.lignes.map((l) => [l.nom, l.terrain, l.niveau])) === JSON.stringify((srv2.alertes || []).map((a) => [a.nom, a.terrain, a.niveau]))
      && b.lignes[0].niveau === 'Contre-indication', JSON.stringify(b.lignes));
    ok('Mode A : aucun bouton « Passer outre », rien d\'exigé', b.lignes.every((l) => !l.bouton && !l.attente) && srv2.bloquantes === 0 && srv2.mode === 'A');
    await saisirMontant(p);
    t = await terminer(p);
    ok('Mode A : la vente se termine malgré les contre-indications (avertissement)', t.corps && t.corps.success !== false && /is_Closed/.test(etatVente(v2)), etatVente(v2));
    ok('Bilan : mode A, aucune trace de levée', nbTraces(v2) === '0');
    b = await bandeau(p);
    ok('Après la vente : bandeau effacé sur l\'écran vide', !b.visible, JSON.stringify(b).slice(0, 120));

    /* ============ MODE B, client associe avant les lignes ============ */
    A.parametre('KEY_CONTRE_INDICATION_MODE', 'B');
    await L.nouvelleVente(p);
    await ajouter(p, NEUTRE, 1);
    const v3 = await L.venteCourante(p); L.noterVente(v3);
    await associerClient(p, NOM);
    b = await bandeau(p);
    ok('Mode B : client associé avant les articles à risque, article neutre seul : pas de bandeau', !b.visible, JSON.stringify(b).slice(0, 200));
    await ajouter(p, IBU, 2);
    await ajouter(p, AUG, 1);
    await p.waitForTimeout(800);
    b = await bandeau(p);
    const bloq = b.lignes.filter((l) => l.bouton);
    ok('Mode B : 3 alertes, 2 contre-indications à lever (ibuprofène × ulcère, amoxicilline × pénicilline) avec « Passer outre »',
      b.visible && b.lignes.length === 3 && bloq.length === 2 && bloq.map((l) => l.regle).sort().join(',') === 'CI_AINS_ULCERE,CI_PENICILLINE_ALLERGIE'
      && /2 contre-indications à lever/.test(b.tete), JSON.stringify(b));
    ok('Mode B : la précaution (HTA) n\'a pas de bouton', b.lignes.some((l) => /HTA|Hypertension/i.test(l.terrain) && !l.bouton));

    /* ergonomie de l'ecran entier avec le bandeau */
    for (const [w, h] of [[1280, 600], [1366, 768], [1920, 1080]]) {
      await p.setViewportSize({ width: w, height: h });
      await p.waitForTimeout(900);
      const cb = await cliquable(p, BANDEAU);
      const cbtn = await elementCliquable(p, '.ci-bandeau button.ci-lever');
      const ct = await cliquable(p, TERMINER);
      /* molette sur la grille jusqu'a la derniere ligne */
      const g = await p.evaluate(() => { const gr = Ext.ComponentQuery.query('doventemanager #contenu #gridContainer #venteGrid')[0]; const b2 = gr.getView().el.dom.getBoundingClientRect(); return { x: b2.left + b2.width / 2, y: b2.top + 10 }; });
      await p.mouse.move(g.x, g.y);
      for (let i = 0; i < 5; i++) { await p.mouse.wheel(0, 400); await p.waitForTimeout(150); }
      const derniere = await p.evaluate(() => { const gr = Ext.ComponentQuery.query('doventemanager #contenu #gridContainer #venteGrid')[0]; const v = gr.getView();
        const n = v.getNodes(); const d = n[n.length - 1]; if (!d) { return { lignes: 0 }; } const b2 = d.getBoundingClientRect(), bv = v.el.dom.getBoundingClientRect();
        return { lignes: n.length, visible: b2.bottom <= bv.bottom + 1 && b2.top >= bv.top - 1 && b2.bottom <= innerHeight }; });
      ok(`[${w}x${h}] bandeau visible, « Passer outre » non recouvert, dernière ligne atteinte, « TERMINER LA VENTE » visible et non recouvert`,
        cb.present && cb.dedans && cbtn.present && cbtn.dedans && cbtn.recoit && derniere.visible && derniere.lignes === 3 && ct.present && ct.dedans && ct.recoit,
        JSON.stringify({ cb, cbtn, ct, derniere }));
    }
    await p.setViewportSize({ width: 1280, height: 600 });
    await p.waitForTimeout(700);

    await saisirMontant(p);
    t = await terminer(p, 4000);
    const toast = await p.evaluate(() => window.zzToasts.join(' | '));
    ok('Mode B : « TERMINER » refusé à l\'écran (aucune requête), vente toujours ouverte, message sans fenêtre',
      t.envoyees === 0 && /is_Process/.test(etatVente(v3)) && /contre-indication/.test(toast) && !(await vues.texteMessage(p)), JSON.stringify({ t, etat: etatVente(v3), toast }));
    /* le serveur refait le controle (poste ancien, autre client) : refus identique */
    const net3 = await p.evaluate(() => Number(testextjs.app.getController('VenteCtr').getNetAmountToPay().montantNet));
    const srvRefus = await api(p, '../api/v1/vente/cloturer/vno', { venteId: v3, clientId, typeRegleId: '1', montantRecu: net3, montantPaye: net3, montantRemis: 0, totalRecap: net3, typeVenteId: '1', natureVenteId: '1', userVendeurId: A.ADMIN });
    ok('Mode B : le serveur refuse aussi la clôture (codeError CONTRE_INDICATION), vente toujours ouverte',
      srvRefus.success === false && srvRefus.codeError === 'CONTRE_INDICATION' && srvRefus.bloquantes === 2 && /is_Process/.test(etatVente(v3)), JSON.stringify(srvRefus).slice(0, 300));

    /* double-clic : ne vaut pas confirmation */
    const btnUlcere = '.ci-bandeau button.ci-lever[data-regle="CI_AINS_ULCERE"]';
    await p.dblclick(btnUlcere);
    await p.waitForTimeout(900);
    b = await bandeau(p);
    ok('Double-clic sur « Passer outre » : aucune levée (le bouton demande « Vendre quand même ? »)', nbTraces(v3) === '0'
      && b.lignes.some((l) => l.regle === 'CI_AINS_ULCERE' && l.bouton === 'Vendre quand même ?'), JSON.stringify(b.lignes));
    const levee1 = p.waitForResponse((r) => /\/levee$/.test(r.url()), { timeout: 20000 });
    await p.click(btnUlcere);
    const rl1 = await (await levee1).json().catch(() => ({}));
    await p.waitForResponse((r) => /\/contre-indications\/vente\/[^/]+(\?|$)/.test(r.url()), { timeout: 20000 }).catch(() => {});
    await p.waitForTimeout(600);
    b = await bandeau(p);
    ok('Levée confirmée dans le bouton : acceptée, une trace (vente, client, produit, règle, utilisateur)', rl1.success === true
      && traces(v3) === [clientId, IBU.id, 'CI_AINS_ULCERE', A.ADMIN].join('/'), traces(v3));
    ok('Bandeau : ibuprofène × ulcère « Levée », il reste 1 contre-indication à lever', b.lignes.some((l) => l.levee && /IBUPROFENE/.test(l.nom))
      && b.lignes.filter((l) => l.bouton).length === 1 && /1 contre-indication à lever/.test(b.tete), JSON.stringify(b));
    t = await terminer(p, 4000);
    ok('Encore bloquée tant que l\'amoxicilline n\'est pas levée', t.envoyees === 0 && /is_Process/.test(etatVente(v3)), JSON.stringify(t));
    /* seconde levee de la meme regle (rejouee) : pas de seconde trace */
    const rejeu = await api(p, '../api/v1/contre-indications/vente/' + v3 + '/levee', { clientId, produitId: IBU.id, regleId: 'CI_AINS_ULCERE' });
    ok('Levée rejouée : pas de seconde trace', rejeu.success === true && nbTraces(v3) === '1', JSON.stringify(rejeu).slice(0, 160));
    const refusInconnue = await api(p, '../api/v1/contre-indications/vente/' + v3 + '/levee', { clientId, produitId: NEUTRE.id, regleId: 'CI_AINS_ULCERE' });
    ok('Levée d\'une alerte qui n\'existe pas : refusée, aucune trace', refusInconnue.success === false && nbTraces(v3) === '1', JSON.stringify(refusInconnue).slice(0, 160));
    const btnAug = '.ci-bandeau button.ci-lever[data-regle="CI_PENICILLINE_ALLERGIE"]';
    await p.click(btnAug);
    await p.waitForTimeout(600);
    const levee2 = p.waitForResponse((r) => /\/levee$/.test(r.url()), { timeout: 20000 });
    await p.click(btnAug);
    await levee2;
    await p.waitForTimeout(1500);
    b = await bandeau(p);
    ok('Les deux levées faites : aucun bouton, en-tête sans « à lever »', b.lignes.every((l) => !l.bouton) && !/à lever/.test(b.tete) && b.lignes.filter((l) => l.levee).length === 2, JSON.stringify(b));
    await saisirMontant(p);
    t = await terminer(p);
    ok('Mode B : la vente se termine après les levées', t.corps && t.corps.success !== false && /is_Closed/.test(etatVente(v3)), JSON.stringify(t.corps).slice(0, 200));
    ok('Bilan : exactement 2 traces pour cette vente, une par levée, et une seule vente clôturée', nbTraces(v3) === '2'
      && traces(v3) === [[clientId, IBU.id, 'CI_AINS_ULCERE', A.ADMIN].join('/'), [clientId, AUG.id, 'CI_PENICILLINE_ALLERGIE', A.ADMIN].join('/')].join(' ; ')
      && q(`SELECT COUNT(*) FROM mvttransaction WHERE pkey = '${v3}'`) === '1', traces(v3));
    ok('Bilan : aucune trace pour les autres ventes du test', q(`SELECT COUNT(*) FROM t_contre_indication_levee WHERE lg_CLIENT_ID = '${clientId}' AND lg_PREENREGISTREMENT_ID <> '${v3}'`) === '0');

    /* ============ MODE B, sans client ============ */
    await L.nouvelleVente(p);
    await ajouter(p, IBU, 1);
    await ajouter(p, AUG, 1);
    const v4 = await L.venteCourante(p); L.noterVente(v4);
    b = await bandeau(p);
    ok('Mode B, sans client : aucun bandeau', !b.visible, JSON.stringify(b).slice(0, 200));
    await saisirMontant(p);
    t = await terminer(p);
    ok('Mode B, sans client : vente terminée, aucune trace', t.corps && t.corps.success !== false && /is_Closed/.test(etatVente(v4)) && nbTraces(v4) === '0', etatVente(v4));
    const inter = await api(p, '../api/v1/monographie/interactions/vente/' + v4);
    console.log('NOTE  interactions (monographies ' + (q("SELECT str_VALUE FROM t_parameters WHERE str_KEY = 'KEY_MONOGRAPHIE_ACTIF'") === '1' ? 'actives' : 'coupées sur ce poste') + ') : ' + JSON.stringify(inter).slice(0, 160));
    ok('Interactions entre produits : le bandeau est servi sans erreur', inter.success === true, JSON.stringify(inter).slice(0, 160));

    /* ============ MENU « Contre-indications » ============ */
    await L.ouvrirEcran(p, 'contreindications');
    await p.waitForFunction(() => { const g = Ext.ComponentQuery.query('contreindications #ciGrille')[0]; return g && g.getStore().getCount() > 0; }, null, { timeout: 30000 });
    const nbEcran = await p.evaluate(() => Ext.ComponentQuery.query('contreindications #ciGrille')[0].getStore().getCount());
    ok('Menu : les règles actives de la base sont listées', String(nbEcran) === q('SELECT COUNT(*) FROM t_contre_indication_regle WHERE bool_ACTIF = 1'), nbEcran);
    for (const [w, h] of [[1280, 600], [1366, 768], [1920, 1080]]) {
      await p.setViewportSize({ width: w, height: h });
      await p.waitForTimeout(700);
      const e = await cliquable(p, 'contreindications #ciBtnEnregistrer');
      const a = await cliquable(p, 'contreindications #ciBtnApercu');
      ok(`[${w}x${h}] menu : « Enregistrer » et « Produits visés » visibles et non recouverts`, e.present && e.dedans && e.recoit && a.present && a.dedans && a.recoit, JSON.stringify({ e, a }));
    }
    await p.setViewportSize({ width: 1280, height: 600 });
    await vues.cliquer(p, 'contreindications #ciNouvelle');
    await vues.choisir(p, 'contreindications combo[name=terrainId]', 'Diabète');
    await vues.cliquer(p, 'contreindications #ciMots'); await p.keyboard.type('IBUPROFENE BIOG, ZZAUDITMOT', { delay: 10 });
    await vues.cliquer(p, 'contreindications textfield[name=libelle]'); await p.keyboard.type(A.MARQUE + ' règle d\'essai', { delay: 10 });
    await vues.choisir(p, 'contreindications combo[name=gravite]', 'Précaution');
    await vues.cliquer(p, 'contreindications textareafield[name=message]'); await p.keyboard.type('Message d\'essai.', { delay: 10 });
    const ap = p.waitForResponse((r) => /regles\/apercu/.test(r.url()), { timeout: 20000 });
    await vues.cliquer(p, 'contreindications #ciBtnApercu');
    await ap; await p.waitForTimeout(500);
    const apercu = await p.evaluate(() => Ext.ComponentQuery.query('contreindications #ciApercu')[0].el.dom.textContent);
    const nbBase = q("SELECT COUNT(*) FROM t_famille WHERE str_STATUT = 'enable' AND str_NAME REGEXP '(^|[^A-Z0-9])IBUPROFENE BIOG'");
    ok('Aperçu des produits visés = base', new RegExp('^' + nbBase + ' produit').test(apercu.trim()) && apercu.indexOf(IBU.nom) >= 0, apercu.slice(0, 160) + ' / base ' + nbBase);
    await vues.cliquer(p, 'contreindications #ciBtnEnregistrer');
    await p.waitForTimeout(600);
    const avantConfirm = q(`SELECT COUNT(*) FROM t_contre_indication_regle WHERE str_LIBELLE LIKE '${A.MARQUE}%'`);
    const enr = p.waitForResponse((r) => /contre-indications\/regles$/.test(r.url()) && r.request().method() === 'POST', { timeout: 20000 });
    await vues.cliquer(p, 'contreindications #ciBtnEnregistrer');
    const re = await (await enr).json().catch(() => ({}));
    regleEssai = re.id;
    await p.waitForTimeout(1500);
    const ligneRegle = q(`SELECT CONCAT_WS('|', lg_TERRAIN_ID, str_TYPE_CIBLE, str_CIBLE, int_GRAVITE, bool_ACTIF, bool_A_RELIRE, lg_USER_ID) FROM t_contre_indication_regle WHERE lg_REGLE_ID = '${regleEssai}'`);
    ok('Enregistrer : rien au premier clic, la règle au second (confirmation dans le bouton)', avantConfirm === '0' && ligneRegle === ['TERRAIN_DIABETE', 'MOT', 'IBUPROFENE BIOG, ZZAUDITMOT', '1', '1', '0', A.ADMIN].join('|'), ligneRegle);
    const venteRegle = await api(p, '../api/v1/contre-indications/vente/' + v3);
    ok('Règle d\'essai lue à la vente : ibuprofène × diabète apparaît pour ce client', (venteRegle.alertes || []).some((a) => a.regleId === regleEssai && a.produitId === IBU.id), JSON.stringify(venteRegle).slice(0, 300));
    await vues.cliquer(p, 'contreindications #ciBtnActiver');
    await p.waitForTimeout(600);
    const des = p.waitForResponse((r) => /\/actif$/.test(r.url()), { timeout: 20000 });
    await vues.cliquer(p, 'contreindications #ciBtnActiver');
    await des; await p.waitForTimeout(800);
    ok('Désactiver (confirmé dans le bouton) : règle inactive en base et plus lue à la vente', q(`SELECT bool_ACTIF FROM t_contre_indication_regle WHERE lg_REGLE_ID = '${regleEssai}'`) === '0'
      && !((await api(p, '../api/v1/contre-indications/vente/' + v3)).alertes || []).some((a) => a.regleId === regleEssai));
    ok('Aucune erreur JavaScript', sess.erreurs.length === 0, sess.erreurs.join(' | '));
  } catch (err) {
    ok('Déroulé sans exception', false, err.stack);
  } finally {
    if (sess) { await sess.b.close().catch(() => {}); }
    if (clientId) { exec(`DELETE FROM t_contre_indication_levee WHERE lg_CLIENT_ID = '${clientId}'`); }
    if (regleEssai) { exec(`DELETE FROM t_contre_indication_levee WHERE lg_REGLE_ID = '${regleEssai}'`); exec(`DELETE FROM t_contre_indication_regle WHERE lg_REGLE_ID = '${regleEssai}'`); }
    exec(`DELETE FROM t_contre_indication_regle WHERE str_LIBELLE LIKE '${A.MARQUE}%'`);
    A.nettoyer();
    ok('Nettoyage : ni trace, ni terrain de client, ni règle d\'essai restants', (!clientId || q(`SELECT COUNT(*) FROM t_client_terrain WHERE lg_CLIENT_ID = '${clientId}'`) === '0')
      && q(`SELECT COUNT(*) FROM t_contre_indication_regle WHERE str_LIBELLE LIKE '${A.MARQUE}%'`) === '0'
      && (!clientId || q(`SELECT COUNT(*) FROM t_contre_indication_levee WHERE lg_CLIENT_ID = '${clientId}'`) === '0'));
    process.exit(A.bilan() ? 1 : 0);
  }
})();
