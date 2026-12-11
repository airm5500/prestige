/* SUGGESTION PAR QUANTITES VENDUES (interblocages du 10/12) : BILAN, RAPPROCHEMENT ET ETAT DES FICHES.
 *
 * Correction du 10/12 : les lignes de la suggestion sont ecrites dans l'ordre des identifiants de produit, tous
 * grossistes confondus (SuggestionImpl.ordreEcriture), et l'etat de commande de la fiche est releve a l'insertion
 * d'une ligne sans lecture verrouillante (V8.4.8). Ce test verifie que la suggestion produit exactement ce qu'elle
 * produisait.
 *
 * Vrai chemin : connexion, menu « Récap articles vendus » (articlevendurecapitulatif), Du / Au poses sur une semaine de
 * ventes de la base, « rechercher », puis fleche du bouton « Suggerer » › « Suggerer les quantités vendues » ; message
 * « Nombre de produits suggérés : N », OK. Deuxieme cas : « Suggerer les quantités de réappro ».
 *
 * Controles, pour chaque cas :
 *  - bilan avant / apres : une suggestion « is_Process » par grossiste des lignes ecrites, aucune suggestion sans
 *    ligne ; nombre de lignes = N annonce a l'ecran ; un produit une seule fois par grossiste ; aucune autre suggestion
 *    modifiee (memes lignes, memes quantites) ; couples produit-grossiste crees = lignes sans couple avant ; fiches
 *    modifiees = seulement des produits des lignes ;
 *  - rapprochement : produits des lignes = produits de la liste affichee (boite d'un produit detail) ; quantite de
 *    chaque ligne d'un produit non detail = quantite vendue affichee (cas « quantités vendues ») ou quantite de
 *    reappro de la fiche, 1 a defaut (cas « réappro ») ;
 *  - coherence : quantite > 0 ; montant = quantite x prix d'achat de la ligne ; etat de commande de chaque fiche
 *    touchee = regle complete (R__proc_indicateur_sugges.sql) ;
 *  - retrait : lignes, suggestions et couples crees retires ; etat de toutes les fiches identique a celui d'avant.
 *
 * Troisieme cas, panne au milieu (10/12, une transaction par produit : EcritureSuggestionLots) : un declencheur d'essai
 * (zze2e_panne_suggestion, retire ensuite) refuse l'ecriture d'un produit choisi au milieu de l'ordre d'ecriture. La
 * suggestion doit rester coherente : ce seul produit manque (signale parmi les ignores), toutes les autres lignes sont
 * celles du premier cas (meme produit, grossiste, quantite), aucune ligne orpheline, aucun produit en double, aucune
 * suggestion vide ; ecran « Suggestions » : nombre de lignes, quantite et total d'achat de chaque suggestion = base.
 * Ancien code (une seule transaction) : la panne annule toute la suggestion (echec du test). La suggestion partielle
 * est ensuite supprimee par l'ecran « Suggestions » (icone Supprimer, « Confirmer ? ») ; quatrieme cas, nouvelle
 * generation : toutes les lignes du premier cas, chacune une seule fois.
 * Cinquieme cas (relecture Codex n° 2, point 2) : la suggestion d'un grossiste est close (declencheur d'essai, comme un
 * autre poste) juste apres l'ecriture d'un produit choisi au milieu ; les produits suivants de ce grossiste sont refuses
 * (ignores annonces), ceux des autres grossistes ecrits. Ancien code : lignes ajoutees a une suggestion close.
 *
 * Base d'essai seulement (ecrit puis retire). Lancement :
 *   BASE=http://localhost:15090/prestige DB_TEST=laborex_audit E2E_BASE_LIBRE=1 node src/test/e2e/reappro/test-suggestion-quantites-vendues-1012.js
 */
const ENV_E2E = require('../outils/poste');
const vues = require('../outils/vues');
const { execFileSync, spawn } = require('child_process');
const { chromium } = require('playwright-core');

const BASE_DB = ENV_E2E.BASE;
const res = [];
const ok = (n, c, d) => { res.push(!!c); console.log((c ? 'PASS' : 'FAIL') + '  ' + n + (d !== undefined ? '  [' + String(d).slice(0, 600) + ']' : '')); };
/* requete passee sur l'entree standard : les listes de milliers d'identifiants depassent la ligne de commande */
const q = (s) => execFileSync('mariadb', [...ENV_E2E.MARIADB, '--default-character-set=utf8mb4', BASE_DB, '-sN'], { input: s, encoding: 'utf8', maxBuffer: 1 << 28 }).replace(/\r/g, '').trim();
const lignes = (s) => q(s).split('\n').filter(Boolean).map((l) => l.split('\t'));
const jour = (d) => d.toISOString().slice(0, 10);
/* ce que le cas en cours a cree, retire aussi si le test s'arrete en route : si l'arret precede la lecture des
   identifiants (message attendu en vain alors que le serveur a valide), ils sont retrouves par difference avec la
   photo prise avant le clic. La liste n'est videe qu'une fois les suppressions faites. */
let aRetirer = null;
let photoAvantCas = null;
/* traces des suppressions faites par l'ecran (journal, lignes retirees), retirees meme si le test s'arrete en route
   (relecture Codex n° 3, point 7) ; entrees du journal limitees a celles ecrites depuis le debut du test */
const traces = { refs: [], ids: [] };
let debutTest = null;
function retirerTraces() {
  if (traces.refs.length) {
    q(`DELETE FROM t_event_log WHERE str_TYPE_LOG IN ('${traces.refs.join("','")}') AND str_TABLE_CONCERN LIKE 'dal.TSuggestionOrder%' AND dt_CREATED >= '${debutTest}'`);
  }
  if (traces.ids.length) {
    q(`DELETE FROM t_suggestion_ligne_retiree WHERE lg_SUGGESTION_ORDER_ID IN ('${traces.ids.join("','")}')`);
  }
  traces.refs = [];
  traces.ids = [];
}
function retirer() {
  if (!aRetirer && photoAvantCas) {
    const maintenant = photo();
    aRetirer = { nouvelles: [...maintenant.suggestions].filter((x) => !photoAvantCas.suggestions.has(x)),
      couples: [...maintenant.couples].filter((x) => !photoAvantCas.couples.has(x)) };
  }
  if (!aRetirer) { return; }
  const { nouvelles, couples } = aRetirer;
  if (nouvelles.length) {
    q(`DELETE FROM t_suggestion_order_details WHERE lg_SUGGESTION_ORDER_ID IN ('${nouvelles.join("','")}')`);
    q(`DELETE FROM t_suggestion_order WHERE lg_SUGGESTION_ORDER_ID IN ('${nouvelles.join("','")}')`);
  }
  if (couples.length) { q(`DELETE FROM t_famille_grossiste WHERE lg_FAMILLE_GROSSISTE_ID IN ('${couples.join("','")}')`); }
  aRetirer = null;
  photoAvantCas = null;
}

const REGLE = (alias) => `CASE
  WHEN EXISTS (SELECT 1 FROM t_order_detail d JOIN t_order o ON o.lg_ORDER_ID = d.lg_ORDER_ID WHERE d.lg_FAMILLE_ID = ${alias}.lg_FAMILLE_ID
    AND d.str_STATUT IN ('passed','pharma') AND COALESCE(o.recu,0) = 0 AND o.str_STATUT <> 'delete') THEN '3/1'
  WHEN EXISTS (SELECT 1 FROM t_order_detail d JOIN t_order o ON o.lg_ORDER_ID = d.lg_ORDER_ID WHERE d.lg_FAMILLE_ID = ${alias}.lg_FAMILLE_ID
    AND d.str_STATUT = 'is_Process' AND COALESCE(o.recu,0) = 0 AND o.str_STATUT <> 'delete') THEN '2/1'
  WHEN EXISTS (SELECT 1 FROM t_order_detail d JOIN t_order o ON o.lg_ORDER_ID = d.lg_ORDER_ID WHERE d.lg_FAMILLE_ID = ${alias}.lg_FAMILLE_ID
    AND d.str_STATUT = 'ENTREE_STOCK' AND COALESCE(o.recu,0) = 0 AND o.str_STATUT <> 'delete') THEN '4/3'
  WHEN EXISTS (SELECT 1 FROM t_suggestion_order_details d JOIN t_suggestion_order s ON s.lg_SUGGESTION_ORDER_ID = d.lg_SUGGESTION_ORDER_ID
    WHERE d.lg_FAMILLE_ID = ${alias}.lg_FAMILLE_ID AND s.str_STATUT IN ('auto','pending','is_Process')) THEN '1/1'
  ELSE '0/0' END`;

function photo() {
  return {
    suggestions: new Set(lignes('SELECT lg_SUGGESTION_ORDER_ID FROM t_suggestion_order').map((r) => r[0])),
    lignesSugg: new Map(lignes("SELECT lg_SUGGESTION_ORDER_DETAILS_ID, CONCAT_WS('|', lg_SUGGESTION_ORDER_ID, lg_FAMILLE_ID, int_NUMBER) FROM t_suggestion_order_details").map((r) => [r[0], r[1]])),
    couples: new Set(lignes('SELECT lg_FAMILLE_GROSSISTE_ID FROM t_famille_grossiste').map((r) => r[0])),
    couplesParCle: new Set(lignes("SELECT CONCAT(lg_FAMILLE_ID, '|', lg_GROSSISTE_ID) FROM t_famille_grossiste").map((r) => r[0])),
    etats: new Map(lignes("SELECT lg_FAMILLE_ID, CONCAT(COALESCE(int_ORERSTATUS,'NULL'), '/', COALESCE(b_CODEINDICATEUR,'NULL')) FROM t_famille").map((r) => [r[0], r[1]]))
  };
}

const PANNE = 'zze2e_panne_suggestion';
const retirerPanne = () => q(`DROP TRIGGER IF EXISTS ${PANNE}`);

async function poserPeriode(p, du, au) {
  await p.waitForFunction(() => Ext.getCmp('dt_debut') && Ext.getCmp('dt_debut').rendered && Ext.getCmp('str_TYPE_TRANSACTION'), null, { timeout: 60000 });
  await vues.saisir(p, '#dt_debut', du.split('-').reverse().join('/'));
  await vues.saisir(p, '#dt_fin', au.split('-').reverse().join('/'));
  await p.evaluate(() => { Ext.getCmp('str_TYPE_TRANSACTION').setValue('ALL'); });
}

async function cas(p, nom, reappro, du, au, opts = {}) {
  const avant = photo();
  photoAvantCas = avant;
  /* « rechercher » puis lecture de la liste affichee (meme route et memes filtres que la grille) */
  await vues.cliquer(p, 'articlevendurecapitulatif button[text=rechercher]');
  await p.waitForFunction(() => { const g = Ext.ComponentQuery.query('articlevendurecapitulatif')[0]; return g && !g.getStore().isLoading(); }, null, { timeout: 120000 });
  const affiches = await p.evaluate(async () => {
    const g = Ext.ComponentQuery.query('articlevendurecapitulatif')[0];
    const st = g.getStore();
    /* filtres de la derniere recherche de la grille (passes au chargement, pas dans extraParams) */
    const pr = Object.assign({}, st.lastOptions && st.lastOptions.params, { start: 0, limit: 100000, page: 1 });
    const r = await fetch('../api/v1/ventestats/article-vendus-recap?' + new URLSearchParams(pr).toString(), { credentials: 'same-origin' });
    const j = await r.json();
    return { total: st.getTotalCount(), data: (j.data || []).map((x) => [x.lgFAMILLEID, Number(x.intQUANTITY)]) };
  });
  if (opts.panne) {
    q(`DELIMITER $$
CREATE TRIGGER ${PANNE} BEFORE INSERT ON t_suggestion_order_details FOR EACH ROW
BEGIN
  IF NEW.lg_FAMILLE_ID = '${opts.panne}' THEN SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'ZZE2E panne simulee'; END IF;
END$$
DELIMITER ;`);
  }
  /* « Suggerer » : fleche du bouton, puis l'entree du menu */
  const id = await p.evaluate(() => Ext.ComponentQuery.query('articlevendurecapitulatif splitbutton[text=Suggerer]')[0].getId());
  const box = await p.locator('#' + id).boundingBox();
  await p.mouse.click(box.x + box.width - 6, box.y + box.height / 2);
  /* fiche tenue par un autre poste pendant la generation (comme une caisse qui cloture une vente) */
  let poste = null;
  if (opts.cloture) {
    /* cloture par un autre poste, des que la ligne du produit du milieu est validee (jamais dans la transaction de la
       generation : un declencheur y serait annule avec elle) ; seulement une suggestion creee par cette generation */
    const debut = q('SELECT NOW()');
    poste = new Promise((fin) => {
      const c = spawn('mariadb', [...ENV_E2E.MARIADB, BASE_DB, '-sN'], { stdio: ['pipe', 'pipe', 'pipe'] });
      let sortie = '';
      c.stdout.on('data', (d) => { sortie += d; });
      c.stderr.on('data', (d) => { sortie += d; });
      c.on('close', (code) => fin({ code, sortie }));
      c.stdin.end(`DELIMITER $$
BEGIN NOT ATOMIC
  DECLARE n INT DEFAULT 0; DECLARE i INT DEFAULT 0;
  WHILE n = 0 AND i < 6000 DO
    SELECT COUNT(*) INTO n FROM t_suggestion_order_details d JOIN t_suggestion_order s ON s.lg_SUGGESTION_ORDER_ID = d.lg_SUGGESTION_ORDER_ID
      WHERE d.lg_FAMILLE_ID = '${opts.cloture}' AND s.lg_GROSSISTE_ID = '${opts.grossisteClos}' AND s.str_STATUT = 'is_Process' AND s.dt_CREATED >= '${debut}';
    IF n = 0 THEN DO SLEEP(0.05); SET i = i + 1; END IF;
  END WHILE;
  UPDATE t_suggestion_order s JOIN t_suggestion_order_details d ON s.lg_SUGGESTION_ORDER_ID = d.lg_SUGGESTION_ORDER_ID
    SET s.str_STATUT = 'cloturee'
    WHERE d.lg_FAMILLE_ID = '${opts.cloture}' AND s.lg_GROSSISTE_ID = '${opts.grossisteClos}' AND s.str_STATUT = 'is_Process' AND s.dt_CREATED >= '${debut}';
  SELECT CONCAT('CLOSE ', ROW_COUNT());
END$$
DELIMITER ;`);
    });
  }
  if (opts.tenir) {
    poste = new Promise((fin) => {
      const c = spawn('mariadb', [...ENV_E2E.MARIADB, BASE_DB, '-sN'], { stdio: ['pipe', 'pipe', 'pipe'] });
      let sortie = '';
      c.stdout.on('data', (d) => { sortie += d; });
      c.stderr.on('data', (d) => { sortie += d; });
      c.on('close', (code) => fin({ code, sortie }));
      c.stdin.end(`START TRANSACTION; SELECT CONCAT('TENUE ', lg_FAMILLE_ID) FROM t_famille WHERE lg_FAMILLE_ID = '${opts.tenir.famille}' FOR UPDATE;
        DO SLEEP(${opts.tenir.secondes}); COMMIT;`);
    });
    await p.waitForTimeout(1500);
  }
  const t0 = Date.now();
  await p.locator('.x-menu-item:visible').filter({ hasText: reappro ? /quantités de réappro/ : /quantités vendues/ }).first().click();
  await p.waitForFunction(() => Ext.ComponentQuery.query('messagebox{isVisible()}').some((m) => /produits suggérés/.test(m.el.dom.textContent)), null, { timeout: 600000 });
  const duree = Date.now() - t0;
  if (opts.cloture) {
    const r = await poste;
    ok(nom + ' : suggestion close par un autre poste pendant la generation', r.code === 0 && r.sortie.includes('CLOSE 1'), r.sortie.trim());
  } else if (poste) {
    const r = await poste;
    ok(nom + ' : la fiche a bien ete tenue par un autre poste pendant la generation', r.code === 0 && r.sortie.includes('TENUE ' + opts.tenir.famille), r.sortie.trim());
  }
  console.log('   ' + nom + ' : duree de la generation (clic -> message) ' + duree + ' ms');
  const message = await vues.texteMessage(p);
  const annonce = Number((message.match(/produits suggérés\s*:\s*(\d+)/) || [])[1]);
  const ignoresAnnonces = Number((message.match(/ignorés\)\s*:\s*(\d+)/) || [0, 0])[1]);
  await p.evaluate(() => { Ext.MessageBox.hide(); });
  if (opts.panne) { retirerPanne(); }

  const apres = photo();
  const nouvelles = [...apres.suggestions].filter((s) => !avant.suggestions.has(s));
  const couplesCrees = [...apres.couples].filter((c) => !avant.couples.has(c));
  aRetirer = { nouvelles, couples: couplesCrees };
  const ls = nouvelles.length ? lignes(`SELECT d.lg_SUGGESTION_ORDER_ID, d.lg_FAMILLE_ID, d.lg_GROSSISTE_ID, d.int_NUMBER, d.int_PRICE, d.int_PAF_DETAIL, s.lg_GROSSISTE_ID, s.str_STATUT,
      f.bool_DECONDITIONNE, COALESCE(f.int_QTE_REAPPROVISIONNEMENT, 0)
    FROM t_suggestion_order_details d JOIN t_suggestion_order s ON s.lg_SUGGESTION_ORDER_ID = d.lg_SUGGESTION_ORDER_ID JOIN t_famille f ON f.lg_FAMILLE_ID = d.lg_FAMILLE_ID
    WHERE d.lg_SUGGESTION_ORDER_ID IN ('${nouvelles.join("','")}')`) : [];
  console.log('   ' + nom + ' : periode ' + du + ' au ' + au + ', ' + affiches.data.length + ' produit(s) affiche(s), ' + annonce + ' annonce(s), '
    + nouvelles.length + ' suggestion(s), ' + ls.length + ' ligne(s)');

  /* bilan */
  ok(nom + ' : des lignes ecrites (jeu d\'essai suffisant)', ls.length >= 5, ls.length);
  ok(nom + ' : nombre de lignes = nombre annonce a l\'ecran', ls.length === annonce, ls.length + ' / ' + annonce);
  const parSugg = new Map();
  ls.forEach((l) => parSugg.set(l[0], (parSugg.get(l[0]) || []).concat([l])));
  ok(nom + ' : aucune suggestion creee sans ligne', nouvelles.every((s) => parSugg.has(s)), nouvelles.filter((s) => !parSugg.has(s)).join(','));
  const grossistes = [...parSugg.values()].map((v) => v[0][6]);
  ok(nom + ' : une suggestion « is_Process » par grossiste, ses lignes du meme grossiste',
    new Set(grossistes).size === grossistes.length && ls.every((l) => (l[7] === 'is_Process' || (opts.cloture && l[7] === 'cloturee' && l[2] === opts.grossisteClos)) && l[2] === l[6]), grossistes.length + ' grossiste(s)');
  const cles = ls.map((l) => l[1] + '|' + l[2]);
  ok(nom + ' : un produit une seule fois par grossiste', new Set(cles).size === cles.length);
  const modifiees = [...avant.lignesSugg].filter(([k, v]) => apres.lignesSugg.get(k) !== v);
  ok(nom + ' : aucune autre suggestion modifiee (lignes et quantites)', modifiees.length === 0, modifiees.length + ' ligne(s)');
  const sansCouple = cles.filter((k) => !avant.couplesParCle.has(k));
  ok(nom + ' : couples crees = lignes sans couple avant', couplesCrees.length === sansCouple.length, couplesCrees.length + ' / ' + sansCouple.length);
  const produitsLignes = new Set(ls.map((l) => l[1]));
  const fichesChangees = [...apres.etats].filter(([k, v]) => avant.etats.get(k) !== v).map(([k]) => k);
  ok(nom + ' : seules les fiches des produits des lignes ont change d\'etat', fichesChangees.every((k) => produitsLignes.has(k)), fichesChangees.filter((k) => !produitsLignes.has(k)).slice(0, 5).join(','));

  /* rapprochement avec la liste affichee */
  ok(nom + ' : liste affichee lue en entier (nombre de lignes = total de la grille, non vide)', affiches.data.length > 0 && affiches.data.length === affiches.total,
    affiches.data.length + ' / ' + affiches.total);
  const qteAffichee = new Map();
  affiches.data.forEach(([f, n]) => qteAffichee.set(f, (qteAffichee.get(f) || 0) + n));
  const parents = new Map(lignes(`SELECT lg_FAMILLE_ID, lg_FAMILLE_PARENT_ID FROM t_famille WHERE bool_DECONDITIONNE = 1 AND lg_FAMILLE_ID IN ('${[...qteAffichee.keys()].join("','") || '-'}')`).map((r) => [r[0], r[1]]));
  const boites = new Set(parents.values());
  /* completude : chaque produit attendu (le detail ramene a sa boite) a sa ligne ou figure parmi les ignores annonces */
  const attendus = new Set([...qteAffichee.keys()].map((x) => parents.get(x) || x));
  ok(nom + ' : lignes creees + produits ignores annonces = produits attendus de la liste affichee',
    ls.length + ignoresAnnonces === attendus.size, ls.length + ' + ' + ignoresAnnonces + ' / ' + attendus.size);
  const horsListe = ls.filter((l) => !qteAffichee.has(l[1]) && !boites.has(l[1]));
  ok(nom + ' : produits des lignes = produits de la liste affichee (ou boite d\'un detail affiche)', horsListe.length === 0, horsListe.slice(0, 5).map((l) => l[1]).join(','));
  const ecartsQte = ls.filter((l) => qteAffichee.has(l[1]) && !boites.has(l[1]) && Number(l[8]) !== 1)
    .filter((l) => Number(l[3]) !== (reappro ? (Number(l[9]) > 0 ? Number(l[9]) : 1) : qteAffichee.get(l[1])));
  ok(nom + ' : quantite de chaque ligne = ' + (reappro ? 'quantite de reappro de la fiche (1 a defaut)' : 'quantite vendue affichee'), ecartsQte.length === 0,
    ecartsQte.slice(0, 5).map((l) => l[1] + ' : ' + l[3] + ' / ' + qteAffichee.get(l[1])).join(' ; '));

  /* coherence */
  ok(nom + ' : quantite > 0 et montant = quantite x prix d\'achat', ls.every((l) => Number(l[3]) > 0 && Number(l[4]) === Number(l[3]) * Number(l[5])),
    ls.filter((l) => !(Number(l[3]) > 0 && Number(l[4]) === Number(l[3]) * Number(l[5]))).slice(0, 3).map((l) => l.join(' ')).join(' ; '));
  const ids = [...produitsLignes];
  const horsRegle = [];
  for (let i = 0; i < ids.length; i += 400) {
    horsRegle.push(...lignes(`SELECT f.lg_FAMILLE_ID, CONCAT(COALESCE(f.int_ORERSTATUS,'NULL'), '/', COALESCE(f.b_CODEINDICATEUR,'NULL')) AS s, ${REGLE('f')} AS a
      FROM t_famille f WHERE f.lg_FAMILLE_ID IN ('${ids.slice(i, i + 400).join("','")}') HAVING s <> a`));
  }
  ok(nom + ' : etat de commande de chaque fiche touchee = regle complete', horsRegle.length === 0, horsRegle.slice(0, 5).map((r) => r.join(' ')).join(' ; '));

  if (opts.reference) {
    /* lignes attendues : celles du premier cas, moins le produit en panne ou les produits venus apres la cloture
       (ceux du lot de la cloture sont valides avec lui : le point de coupure est lu, puis verifie) */
    const cle = (l) => l[1] + '|' + l[2] + '|' + l[3];
    let coupure = null;
    if (opts.cloture) {
      const ecrits = ls.filter((l) => l[2] === opts.grossisteClos).map((l) => l[1]).sort();
      coupure = ecrits[ecrits.length - 1];
      const refG = opts.reference.filter((l) => l[2] === opts.grossisteClos).map((l) => l[1]).sort();
      ok(nom + ' : produits de ce grossiste ecrits jusqu a la cloture (au moins jusqu au produit du milieu), tous refuses ensuite',
        coupure >= opts.cloture && JSON.stringify(ecrits) === JSON.stringify(refG.filter((x) => x <= coupure)), (coupure || '') + ' / ' + opts.cloture);
    }
    const retirees = opts.reference.filter((l) => (opts.panne && l[1] === opts.panne) || (opts.perdu && l[1] === opts.perdu)
      || (opts.cloture && l[2] === opts.grossisteClos && l[1] > coupure));
    const attendu = opts.reference.filter((l) => !retirees.includes(l)).map(cle).sort();
    const obtenu = ls.map(cle).sort();
    ok(nom + ' : lignes ecrites = celles du premier cas' + (retirees.length ? ' moins ' + retirees.length + ' refusee(s)' : '') + ' (produit, grossiste, quantite), aucune en double',
      JSON.stringify(attendu) === JSON.stringify(obtenu), obtenu.length + ' / ' + attendu.length);
    ok(nom + ' : lignes refusees comptees parmi les ignores annonces', ignoresAnnonces === opts.ignoresReference + retirees.length,
      ignoresAnnonces + ' / ' + opts.ignoresReference + ' + ' + retirees.length);
    if (opts.cloture) {
      const statuts = [...new Set(ls.filter((l) => l[2] === opts.grossisteClos).map((l) => l[7]))];
      ok(nom + ' : suggestion de ce grossiste close, les autres « is_Process »',
        statuts.length === 1 && statuts[0] === 'cloturee' && ls.every((l) => l[2] === opts.grossisteClos || l[7] === 'is_Process'), statuts.join(','));
      ok(nom + ' : la cloture a bien eu lieu au milieu (des lignes refusees, des lignes ecrites chez ce grossiste)',
        retirees.length > 0 && ls.some((l) => l[2] === opts.grossisteClos), retirees.length);
    }
  }
  if (opts.panne) {
    const orphelines = q(`SELECT COUNT(*) FROM t_suggestion_order_details d LEFT JOIN t_suggestion_order s ON s.lg_SUGGESTION_ORDER_ID = d.lg_SUGGESTION_ORDER_ID
      WHERE s.lg_SUGGESTION_ORDER_ID IS NULL`);
    ok(nom + ' : aucune ligne orpheline en base', orphelines === '0', orphelines);
    /* ecran « Suggestions » : meme route que sa grille, suggestions creees seulement */
    const lib2 = await p.evaluate(() => { let r = null; Ext.ComponentQuery.query('navigation')[0].getStore().getRootNode()
      .cascadeBy((n) => { if (!r && n.get('id') === 'i_sugg_manager' && n.parentNode) { r = [n.parentNode.get('text'), n.get('text')]; } }); return r; });
    await vues.ouvrirEcran(p, lib2 ? lib2[0] : '', lib2 ? lib2[1] : 'Suggestions', 'i_sugg_manager');
    await p.waitForFunction(() => { const g = Ext.getCmp('i_sugg_managerID'); return g && g.isVisible(true) && !g.getStore().isLoading(); }, null, { timeout: 60000 });
    const ecran = await p.evaluate(async () => {
      const st = Ext.getCmp('i_sugg_managerID').getStore();
      const pr = Object.assign({}, st.lastOptions && st.lastOptions.params, { start: 0, limit: 100000, page: 1 });
      const r = await fetch('../api/v1/suggestion/list?' + new URLSearchParams(pr).toString(), { credentials: 'same-origin' });
      const j = await r.json();
      return (j.data || []).map((x) => [x.lg_SUGGESTION_ORDER_ID, Number(x.int_NOMBRE_ARTICLES), Number(x.int_NUMBER), Number(x.int_TOTAL_ACHAT)]);
    });
    const base = new Map(lignes(`SELECT lg_SUGGESTION_ORDER_ID, COUNT(*), SUM(int_NUMBER), SUM(int_NUMBER * int_PAF_DETAIL) FROM t_suggestion_order_details
      WHERE lg_SUGGESTION_ORDER_ID IN ('${nouvelles.join("','")}') GROUP BY lg_SUGGESTION_ORDER_ID`).map((r) => [r[0], r.slice(1).map(Number)]));
    const vus = ecran.filter((e) => base.has(e[0]));
    const ecarts = vus.filter((e) => JSON.stringify(e.slice(1)) !== JSON.stringify(base.get(e[0])));
    ok(nom + ' : ecran Suggestions = base (lignes, quantite, total d\'achat) pour chaque suggestion creee',
      vus.length === nouvelles.length && ecarts.length === 0,
      vus.length + ' / ' + nouvelles.length + ' affichee(s) ; ecarts : ' + ecarts.slice(0, 3).map((e) => e.join(' ') + ' base ' + base.get(e[0]).join(' ')).join(' ; '));
    /* suppression de la suggestion partielle par l'ecran : recherche de sa reference, icone Supprimer, « Confirmer ? » */
    const refs = [];
    for (const id of nouvelles) {
      const ref = q(`SELECT str_REF FROM t_suggestion_order WHERE lg_SUGGESTION_ORDER_ID = '${id}'`);
      refs.push(ref);
      traces.refs.push(ref);
      traces.ids.push(id);
      /* le champ « Recherche » cherche un produit, pas une reference : la suggestion est cherchee page par page
         (premiere page, puis « page suivante » de la barre du bas), par son identifiant dans la grille (relecture
         Codex n° 3, point 6 : jamais une autre ligne qui contiendrait le meme texte) */
      const barre = (bouton) => p.evaluate((b) => Ext.getCmp('i_sugg_managerID').down('pagingtoolbar').down('#' + b).getId(), bouton);
      const attendreGrille = () => p.waitForFunction(() => !Ext.getCmp('i_sugg_managerID').getStore().isLoading(), null, { timeout: 60000 });
      const noeud = () => p.evaluate((x) => { const g = Ext.getCmp('i_sugg_managerID'); const r = g.getStore().findRecord('lg_SUGGESTION_ORDER_ID', x, 0, false, true, true);
        const n = r && g.getView().getNode(r); return n ? n.id : null; }, id);
      await p.locator('#' + await barre('refresh')).click();
      await attendreGrille();
      if (await p.evaluate(() => Ext.getCmp('i_sugg_managerID').getStore().currentPage) !== 1) {
        await p.locator('#' + await barre('first')).click();
        await attendreGrille();
      }
      for (let page = 0; page < 50 && !(await noeud()); page++) {
        if (await p.evaluate(() => Ext.getCmp('i_sugg_managerID').down('pagingtoolbar').down('#next').isDisabled())) { break; }
        await p.locator('#' + await barre('next')).click();
        await attendreGrille();
      }
      const idNoeud = await noeud();
      if (!idNoeud) { throw new Error('suggestion ' + ref + ' introuvable dans l\'ecran Suggestions'); }
      const ligne = p.locator('#' + idNoeud);
      await ligne.scrollIntoViewIfNeeded();
      await ligne.locator('img.x-action-col-icon[data-qtip^="Supprimer"]').first().click();
      /* « Confirmer ? » ignore un clic dans les 400 ms qui suivent son apparition (garde contre le double-clic) :
         un utilisateur lit le bouton avant de cliquer */
      await p.locator('.prestige-confirmer-icone').waitFor();
      await p.waitForTimeout(700);
      await p.locator('.prestige-confirmer-icone').click();
      if (!(await vues.attendreMessage(p, 'Opération terminée', 60000))) { throw new Error('suppression de ' + ref + ' : pas de message « Opération terminée »'); }
      await p.evaluate(() => { Ext.MessageBox.hide(); });
    }
    const restantes = q(`SELECT (SELECT COUNT(*) FROM t_suggestion_order_details WHERE lg_SUGGESTION_ORDER_ID IN ('${nouvelles.join("','")}'))
      + (SELECT COUNT(*) FROM t_suggestion_order WHERE lg_SUGGESTION_ORDER_ID IN ('${nouvelles.join("','")}'))`);
    ok(nom + ' : suggestion partielle supprimee par l\'ecran Suggestions (ni en-tete ni ligne en base)', restantes === '0', restantes);
    /* traces de la suppression (journal, lignes retirees) : relues, puis retirees */
    const ouRefs = `str_TYPE_LOG IN ('${refs.join("','")}') AND str_TABLE_CONCERN LIKE 'dal.TSuggestionOrder%'`;
    const journal = q(`SELECT COUNT(*) FROM t_event_log WHERE ${ouRefs} AND dt_CREATED >= '${debutTest}'`);
    const retireesBase = q(`SELECT COUNT(*) FROM t_suggestion_ligne_retiree WHERE lg_SUGGESTION_ORDER_ID IN ('${nouvelles.join("','")}')`);
    ok(nom + ' : suppression tracee (une entree de journal par suggestion, une ligne retiree par ligne)',
      journal === String(nouvelles.length) && retireesBase === String(ls.length), journal + ' / ' + nouvelles.length + ' ; ' + retireesBase + ' / ' + ls.length);
    retirerTraces();
    /* retour au recapitulatif : l'ecran est recree, periode et type de vente a reposer (relecture Codex n° 3, point 5) */
    await vues.ouvrirEcran(p, opts.recap[0], opts.recap[1], 'articlevendurecapitulatif');
    await poserPeriode(p, du, au);
  }

  /* retrait : lignes (les declencheurs recalculent l'etat), suggestions, couples */
  const resultat = { ls, ignoresAnnonces, duree };
  retirer();
  const fin = photo();
  const restes = [...fin.etats].filter(([k, v]) => avant.etats.get(k) !== v);
  ok(nom + ' : retrait complet (suggestions, lignes, couples) et etat de toutes les fiches comme avant',
    fin.suggestions.size === avant.suggestions.size && fin.couples.size === avant.couples.size && fin.lignesSugg.size === avant.lignesSugg.size && restes.length === 0,
    restes.length + ' fiche(s) d\'etat different : ' + restes.slice(0, 3).map(([k, v]) => k + ' ' + avant.etats.get(k) + ' -> ' + v).join(', '));
  return resultat;
}

(async () => {
  const garde = ['laborex_audit', 'capitale', 'clementine_sugg'];
  if (!garde.includes(BASE_DB)) { console.log('NON JOUE : base ' + BASE_DB + ' hors des copies d\'essai (' + garde.join(', ') + ')'); process.exit(2); }
  /* une semaine de ventes terminees de la base : la derniere journee d au moins 100 ventes (les essais laissent des
     journees isolees de quelques ventes, trop maigres pour un jeu varie), et les six jours qui la precedent */
  const derniere = q("SELECT MAX(j) FROM (SELECT DATE(dt_UPDATED) j FROM t_preenregistrement WHERE str_STATUT = 'is_Closed' AND b_IS_CANCEL = 0 GROUP BY j HAVING COUNT(*) >= 100) x");
  const au = derniere;
  const du = jour(new Date(new Date(derniere + 'T12:00:00Z').getTime() - 6 * 86400000));
  debutTest = q('SELECT NOW()');
  const navigateur = await ENV_E2E.lancer(chromium);
  const p = await navigateur.newPage();
  p.setDefaultTimeout(120000);
  try {
    await vues.connexion(p, ENV_E2E.LOGIN, 'e2etest');
    const lib = await p.evaluate(() => { let r = null; Ext.ComponentQuery.query('navigation')[0].getStore().getRootNode()
      .cascadeBy((n) => { if (!r && n.get('id') === 'articlevendurecapitulatif' && n.parentNode) { r = [n.parentNode.get('text'), n.get('text')]; } }); return r; });
    await vues.ouvrirEcran(p, lib ? lib[0] : '', lib ? lib[1] : 'Récap articles vendus', 'articlevendurecapitulatif');
    await poserPeriode(p, du, au);
    /* MESURE=n (seul sur le poste, sous le verrou global) : n generations completes, duree de chacune, puis arret */
    if (Number(process.env.MESURE) > 0) {
      const durees = [];
      for (let i = 0; i < Number(process.env.MESURE); i++) { durees.push((await cas(p, 'mesure ' + (i + 1), false, du, au)).duree); }
      const tri = [...durees].sort((a, b) => a - b);
      console.log('   MESURE ' + JSON.stringify({ durees, mediane: tri[Math.floor(tri.length / 2)], min: tri[0], max: tri[tri.length - 1] }));
      return;
    }
    const ref = await cas(p, 'quantites vendues', false, du, au);
    await cas(p, 'quantites de reappro', true, du, au);
    /* produit en panne : au milieu de l'ordre d'ecriture (un produit n'a qu'un grossiste sur ce chemin : son grossiste principal) */
    const produits = [...new Set(ref.ls.map((l) => l[1]))].sort();
    if (produits.length < 3) { throw new Error('jeu d\'essai trop maigre pour la panne au milieu : ' + produits.length + ' produit(s)'); }
    const panne = produits[Math.floor(produits.length / 2)];
    console.log('   panne simulee sur le produit ' + panne + ' (' + produits.length + ' produits)');
    const recap = lib || ['', 'Récap articles vendus'];
    const commun = { reference: ref.ls, ignoresReference: ref.ignoresAnnonces, recap };
    await cas(p, 'panne au milieu', false, du, au, Object.assign({ panne }, commun));
    await cas(p, 'nouvelle generation apres suppression de la partielle', false, du, au, commun);
    /* cloture au milieu : produit au milieu des produits d'un grossiste qui en a au moins 3 */
    const parG = new Map();
    ref.ls.forEach((l) => parG.set(l[2], (parG.get(l[2]) || []).concat([l[1]])));
    const [gClos, fs] = [...parG].sort((a, b) => b[1].length - a[1].length)[0];
    if (fs.length < 3) { throw new Error('aucun grossiste d\'au moins 3 produits pour la cloture au milieu'); }
    const clos = fs.sort()[Math.floor(fs.length / 2)];
    console.log('   cloture par un autre poste apres le produit ' + clos + ' (grossiste ' + gClos + ', ' + fs.length + ' produits)');
    await cas(p, 'suggestion close pendant la generation', false, du, au, Object.assign({ cloture: clos, grossisteClos: gClos }, commun));
    /* fiche tenue par un autre poste (lots en SKIP LOCKED) : 4 s, le produit est saute puis ecrit ; au-dela du delai
       d'attente du serveur, il est signale « Erreur technique », jamais perdu en silence (attendus = ecrits + signales) */
    const attente = Number(q('SELECT @@innodb_lock_wait_timeout'));
    const tenu = produits[Math.floor(produits.length / 3)];
    const perdu = produits[Math.floor(produits.length * 2 / 3)];
    /* au-dela : plus longue que la generation et que l'attente du dernier recours reunies */
    const longue = attente * 2 + 30;
    console.log('   fiche tenue 4 s : ' + tenu + ' ; fiche tenue ' + longue + ' s : ' + perdu);
    await cas(p, 'fiche tenue 4 s par un autre poste', false, du, au, Object.assign({ tenir: { famille: tenu, secondes: 4 } }, commun));
    await cas(p, 'fiche tenue au-dela du delai d attente du serveur', false, du, au, Object.assign({ tenir: { famille: perdu, secondes: longue }, perdu }, commun));
  } catch (e) {
    ok('deroulement sans erreur', false, e.message);
  } finally {
    try { retirerPanne(); retirer(); retirerTraces(); } catch (e) { ok('retrait apres arret', false, e.message); }
    await navigateur.close();
  }
  const ko = res.filter((x) => !x).length;
  console.log('\n' + (res.length - ko) + '/' + res.length + (ko ? ' ECHEC' : ' OK'));
  process.exit(ko ? 1 : 0);
})();
