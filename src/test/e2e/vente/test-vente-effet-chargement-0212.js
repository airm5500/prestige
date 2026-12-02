/* EFFET DE CHARGEMENT DE L'ECRAN DE VENTE (demande du 02/12, parametre VENTE_EFFET_CHARGEMENT : actuel, simple, mieux).
 *
 * Vrai chemin de l'ecran, joue une fois par mode (le parametre est pose en base, puis l'ecran est rouvert : il le relit
 * a l'ouverture) : menu Ventes, « Nouvelle vente », CIP tape dans le champ produit puis Entree, montant recu tape,
 * « TERMINER LA VENTE », question du ticket : Non.
 *  - comptant 1 : trois produits differents ;
 *  - comptant 2 : quatre saisies dont un produit tape deux fois (quantite 2), puis une double Entree sur un produit
 *    deja present (une seule unite en plus attendue) ;
 *  - comptant 3 : un seul produit ;
 *  - assurance : client assure d'essai, bon, deux produits.
 * A chaque ajout :
 *  - rapprochement grille = base, ligne par ligne (CIP, quantite, montant), total de l'ecran = vente en base ;
 *  - ce que la caissiere voit pendant l'attente : boite « En cours de traitement » et voile « En cours de chargement »
 *    attendus en « actuel » seulement ; en « mieux », une seule requete (pas de rechargement GET deatails).
 * A chaque cloture : bilan avant / apres (statut clos, lignes = saisies, montant = somme des lignes = net, un seul
 * reglement et un seul mouvement de caisse au net, stock = avant - quantites vendues) ; en « mieux », la grille est
 * videe sans rechargement.
 * Delais mesures par mode (ajout : Entree -> grille a jour ; cloture : clic -> ecran pret), plafonds du test du 02/12.
 * Donnees retirees a la fin (ventes, stocks, parametre remis). Lancement seul :
 *   BASE=http://localhost:10090/prestige node src/test/e2e/vente/test-vente-effet-chargement-0212.js
 * MODES=actuel,simple,mieux (defaut) pour n'en jouer qu'une partie.
 */
const C = require('../audits/commun');
const L = require('../ligne-comptant/commun');
const { ok, q } = C;
const vues = L.vues;

const MODES = (process.env.MODES || 'actuel,simple,mieux').split(',');
const PLAFOND_AJOUT_MS = Number(process.env.PLAFOND_AJOUT_MS || 1500);
const PLAFOND_AJOUT_MEDIANE_MS = Number(process.env.PLAFOND_AJOUT_MEDIANE_MS || 700);
const PLAFOND_CLOTURE_MS = Number(process.env.PLAFOND_CLOTURE_MS || 3000);
const mediane = (t) => { const s = [...t].sort((a, b) => a - b); return s.length ? s[Math.floor((s.length - 1) / 2)] : null; };

/* grille : CIP:quantite:montant de chaque ligne, triee par CIP ; total affiche */
const grille = (p) => p.evaluate((g) => { const x = Ext.ComponentQuery.query(g)[0]; if (!x) { return null; }
  const l = x.getStore().getRange().map((r) => r.get('intCIP') + ':' + r.get('intQUANTITY') + ':' + r.get('intPRICE')).sort();
  return { lignes: l.join(','), total: x.getStore().getTotalCount() }; }, L.GRILLE);
const empreinte = async (p) => (await grille(p)).lignes;
const base = (id) => q(`SELECT IFNULL(GROUP_CONCAT(x ORDER BY x), '') FROM (SELECT CONCAT(f.int_CIP, ':', d.int_QUANTITY, ':', d.int_PRICE) x`
  + ` FROM t_preenregistrement_detail d JOIN t_famille f ON f.lg_FAMILLE_ID = d.lg_FAMILLE_ID WHERE d.lg_PREENREGISTREMENT_ID = '${id}') t`);

/* observateur dans la page : boite « patienter » ou voile de chargement visibles au moins une image ; requetes */
async function observer(p) {
  await p.evaluate(() => {
    window.__vu = { boite: false, voile: false };
    if (window.__obs) { return; }
    window.__obs = true;
    const tour = () => {
      const b = Ext.ComponentQuery.query('messagebox').some((m) => m.isVisible() && /patienter/i.test(m.msg && m.msg.getEl ? m.msg.getEl().dom.textContent : (m.el ? m.el.dom.textContent : '')));
      const v = Array.from(document.querySelectorAll('.x-mask-msg')).some((e) => e.offsetParent !== null && /chargement/i.test(e.textContent));
      if (b) { window.__vu.boite = true; }
      if (v) { window.__vu.voile = true; }
      requestAnimationFrame(tour);
    };
    requestAnimationFrame(tour);
  });
}
const vu = (p) => p.evaluate(() => Object.assign({}, window.__vu));
const remettreVu = (p) => p.evaluate(() => { window.__vu = { boite: false, voile: false }; });

async function ajouter(p, cip, requetes, double) {
  await vues.cliquer(p, L.CHAMP_PRODUIT);
  await p.keyboard.press('Control+A');
  await p.keyboard.type(cip, { delay: 15 });
  const avant = await empreinte(p);
  await remettreVu(p);
  const n0 = requetes.length;
  const rep = p.waitForResponse((r) => /\/vente\/add\/(vno|item|assurance)/.test(r.url()), { timeout: 60000 });
  const t0 = Date.now();
  await p.keyboard.press('Enter');
  if (double) { await p.keyboard.press('Enter'); }
  const r = await rep;
  await p.waitForFunction(([g, a]) => { const x = Ext.ComponentQuery.query(g)[0]; return x && x.getStore().getRange()
    .map((y) => y.get('intCIP') + ':' + y.get('intQUANTITY') + ':' + y.get('intPRICE')).sort().join(',') !== a; }, [L.GRILLE, avant], { timeout: 60000, polling: 20 });
  const ms = Date.now() - t0;
  await p.waitForTimeout(double ? 1500 : 400);
  const corps = await r.json().catch(() => ({}));
  return { ms, http: r.status(), vu: await vu(p), requetes: requetes.slice(n0), avecLignes: !!corps.lignes };
}

async function cloturerComptant(p, requetes) {
  const net = await p.evaluate(() => testextjs.app.getController('VenteCtr').current.intPRICE);
  for (let essai = 0; essai < 3; essai++) {
    await vues.cliquer(p, 'doventemanager #contenu #montantRecu');
    await p.keyboard.press('Control+A');
    await p.keyboard.type(String(net), { delay: 40 });
    await p.waitForTimeout(300);
    const saisi = await p.evaluate(() => Number(String(Ext.ComponentQuery.query('doventemanager #contenu #montantRecu')[0].getValue()).replace(/\D/g, '')));
    if (saisi === net) { break; }
  }
  await p.keyboard.press('Tab');
  await p.waitForTimeout(600);
  await remettreVu(p);
  const n0 = requetes.length;
  const rep = p.waitForResponse((x) => /\/vente\/cloturer\/vno/.test(x.url()), { timeout: 120000 });
  rep.catch(() => {});
  const t0 = Date.now();
  /* double clic : une seule cloture attendue */
  await p.locator('.x-btn').filter({ has: p.locator('text=/TERMINER/i') }).filter({ visible: true }).first().dblclick().catch(async () => {
    await vues.cliquer(p, 'doventemanager #contenu [xtype=toolbar] #btnCloture'); });
  const x = await rep;
  const msServeur = Date.now() - t0;
  await p.waitForFunction((g) => { const b = Ext.ComponentQuery.query('messagebox').some((m) => m.isVisible() && !/patienter/i.test(m.el.dom.textContent));
    const x = Ext.ComponentQuery.query(g)[0]; return b || (x && x.getStore().getCount() === 0); }, L.GRILLE, { timeout: 60000, polling: 20 });
  const msEcran = Date.now() - t0;
  await p.waitForTimeout(500);
  for (let i = 0; i < 5 && await vues.texteMessage(p); i++) { await vues.repondre(p, 'no').catch(() => {}); await p.waitForTimeout(600); }
  await p.waitForTimeout(800);
  return { http: x.status(), net, msServeur, msEcran, vu: await vu(p), requetes: requetes.slice(n0) };
}

(async () => {
  let sess = null;
  const mesures = {};
  try {
    C.ouvrirCaisse();
    const P = [0, 1, 2, 3, 4, 5, 6, 7].map((i) => L.produitSimple(70 + i));
    const cips = P.map((x) => L.cip(x));
    ok('Précondition : huit produits distincts à CIP unique', new Set(P.map((x) => x.id)).size === 8 && cips.every(Boolean), cips.join(','));
    const TP = C.tiersPayant('EF', '1');
    const VENTES = [[0, 1, 2], [3, 4, 4, 5], [1]];

    for (const mode of MODES) {
      C.parametre('VENTE_EFFET_CHARGEMENT', mode);
      const ajouts = [], clotures = [], resultats = [];
      const stockAvant = P.map((x) => C.stock(x));
      const vendus = P.map(() => 0);
      sess = await C.connecter();
      const p = sess.p;
      const requetes = [];
      p.on('request', (r) => { if (/\/api\/v1\/vente\//.test(r.url())) { requetes.push(r.method() + ' ' + r.url().replace(/^.*\/api\/v1\/vente\//, '').split('?')[0]); } });
      await p.waitForFunction(() => { const n = Ext.ComponentQuery.query('navigation')[0];
        return n && n.getStore().getRootNode().childNodes.length > 0 && !n.getStore().isLoading(); }, null, { timeout: 120000 });
      await L.nouvelleVente(p);
      await observer(p);
      const lu = await p.evaluate(() => testextjs.app.getController('VenteCtr').modeEffet());
      ok(`[${mode}] l'écran a relu le paramètre à l'ouverture`, lu === mode, lu);

      const controleAjout = (a, id, quoi) => {
        const ecran = a.ecran, enBase = base(id);
        ok(`[${mode}] ${quoi} : grille = base ligne par ligne`, a.http === 200 && ecran === enBase, JSON.stringify({ ecran, enBase }));
        const attenduBoite = mode === 'actuel';
        ok(`[${mode}] ${quoi} : boîte d'attente ${attenduBoite ? 'montrée' : 'absente'}, voile ${attenduBoite ? 'montré' : 'absent'}`,
          a.vu.boite === attenduBoite && (attenduBoite || a.vu.voile === false), JSON.stringify(a.vu));
        const rechargements = a.requetes.filter((x) => /deatails/.test(x)).length;
        ok(`[${mode}] ${quoi} : ${mode === 'mieux' ? 'lignes reçues avec l\'ajout, aucun rechargement' : 'grille rechargée (GET deatails)'}`,
          mode === 'mieux' ? (a.avecLignes && rechargements === 0) : (!a.avecLignes && rechargements >= 1), a.requetes.join(' | '));
      };

      for (let v = 0; v < VENTES.length; v++) {
        if (v > 0) { await L.nouvelleVente(p); }
        for (const i of VENTES[v]) {
          const a = await ajouter(p, cips[i], requetes);
          ajouts.push(a.ms);
          vendus[i]++;
          const id = await L.venteCourante(p);
          a.ecran = await empreinte(p);
          controleAjout(a, id, `vente ${v + 1}, ajout ${cips[i]}`);
        }
        if (v === 1) {
          /* double Entree sur un produit deja present : une seule unite de plus */
          const id = await L.venteCourante(p);
          const qAvant = Number(q(`SELECT IFNULL(SUM(int_QUANTITY), 0) FROM t_preenregistrement_detail WHERE lg_PREENREGISTREMENT_ID = '${id}' AND lg_FAMILLE_ID = '${P[3].id}'`));
          const a = await ajouter(p, cips[3], requetes, true);
          vendus[3]++;
          const qApres = Number(q(`SELECT IFNULL(SUM(int_QUANTITY), 0) FROM t_preenregistrement_detail WHERE lg_PREENREGISTREMENT_ID = '${id}' AND lg_FAMILLE_ID = '${P[3].id}'`));
          const envois = a.requetes.filter((x) => /add\//.test(x)).length;
          a.ecran = await empreinte(p);
          /* en « actuel », la seconde Entree part aussi (comportement d'origine) : seule l'unite en plus est exigee */
          ok(`[${mode}] double Entrée : une seule unité ajoutée${mode === 'actuel' ? '' : ', une seule requête d\'ajout'}`,
            qApres === qAvant + 1 && (mode === 'actuel' || envois === 1) && a.ecran === base(id),
            JSON.stringify({ qAvant, qApres, envois, requetes: a.requetes }));
        }
        const id = await L.venteCourante(p);
        L.noterVente(id);
        const ecranLignes = await empreinte(p);
        const c = await cloturerComptant(p, requetes);
        clotures.push(c.msEcran);
        resultats.push({ id, saisies: VENTES[v].concat(v === 1 ? [3] : []), c, ecranLignes });
        ok(`[${mode}] clôture ${v + 1} : une seule clôture envoyée (double clic), boîte ${mode === 'actuel' ? 'montrée' : 'absente'}`,
          c.requetes.filter((x) => /cloturer/.test(x)).length === 1 && c.vu.boite === (mode === 'actuel'), JSON.stringify(c.vu) + ' ' + c.requetes.join(' | '));
        const rechargeGrille = c.requetes.filter((x) => /deatails/.test(x)).length;
        ok(`[${mode}] clôture ${v + 1} : grille de la vente suivante ${mode === 'mieux' ? 'vidée sans rechargement' : 'rechargée'}`,
          mode === 'mieux' ? rechargeGrille === 0 : rechargeGrille >= 1, c.requetes.join(' | '));
      }

      /* vente assurance : client assure d'essai, bon, deux produits */
      await C.clientAssure(sess.api, 'EF' + mode.slice(0, 2).toUpperCase(), [{ tp: TP, taux: 70 }]);
      await L.nouvelleVente(p);
      await L.passerEnAssurance(p);
      await L.choisirClient(p, C.MARQUE + ' EF' + mode.slice(0, 2).toUpperCase());
      await L.saisirBon(p, 1, C.MARQUE + '-BON-EF-' + mode);
      for (const i of [6, 7]) {
        const a = await ajouter(p, cips[i], requetes);
        ajouts.push(a.ms);
        vendus[i]++;
        const idA = await L.venteCourante(p);
        a.ecran = await empreinte(p);
        controleAjout(a, idA, `assurance, ajout ${cips[i]}`);
      }
      const idA = await L.venteCourante(p);
      L.noterVente(idA);
      const cA = await L.terminerVente(p);
      ok(`[${mode}] assurance : clôture acceptée, un seul règlement, un seul mouvement de caisse`,
        cA.http === 200 && cA.success === true && L.reglements(idA).split(' ; ').length === 1 && L.mouvements(idA).split(' ; ').length === 1
        && L.vente(idA).statut === 'is_Closed', JSON.stringify({ c: String(JSON.stringify(cA)).slice(0, 160), r: L.reglements(idA), m: L.mouvements(idA) }));

      const maxAjout = Math.max(...ajouts), medAjout = mediane(ajouts);
      mesures[mode] = { medAjout, maxAjout, ajouts, clotures };
      ok(`[${mode}] ajout d'un produit : chaque ajout <= ${PLAFOND_AJOUT_MS} ms, médiane <= ${PLAFOND_AJOUT_MEDIANE_MS} ms`,
        maxAjout <= PLAFOND_AJOUT_MS && medAjout <= PLAFOND_AJOUT_MEDIANE_MS, 'médiane ' + medAjout + ' ms, max ' + maxAjout + ' ms, mesures ' + ajouts.join('/'));
      ok(`[${mode}] clôture : écran prêt <= ${PLAFOND_CLOTURE_MS} ms`, Math.max(...clotures) <= PLAFOND_CLOTURE_MS,
        'écran ' + clotures.join('/') + ' ms ; serveur ' + resultats.map((r) => r.c.msServeur).join('/') + ' ms');

      /* bilan avant / apres, vente par vente */
      resultats.forEach((r, n) => {
        const attendu = {};
        r.saisies.forEach((i) => { attendu[P[i].id] = (attendu[P[i].id] || 0) + 1; });
        const lignesBase = q(`SELECT IFNULL(GROUP_CONCAT(CONCAT(lg_FAMILLE_ID, ':', s) ORDER BY lg_FAMILLE_ID), '') FROM (SELECT lg_FAMILLE_ID, SUM(int_QUANTITY) s`
          + ` FROM t_preenregistrement_detail WHERE lg_PREENREGISTREMENT_ID = '${r.id}' GROUP BY lg_FAMILLE_ID) t`);
        const attenduTxt = Object.keys(attendu).sort().map((k) => k + ':' + attendu[k]).join(',');
        const v = q(`SELECT CONCAT_WS('|', str_STATUT, int_PRICE, (SELECT SUM(int_PRICE) FROM t_preenregistrement_detail d WHERE d.lg_PREENREGISTREMENT_ID = p.lg_PREENREGISTREMENT_ID))`
          + ` FROM t_preenregistrement p WHERE lg_PREENREGISTREMENT_ID = '${r.id}'`).split('|');
        const regl = q(`SELECT IFNULL(GROUP_CONCAT(CONCAT_WS('/', type_regelement, montant) SEPARATOR ' ; '), 'aucun') FROM vente_reglement WHERE vente_id = '${r.id}'`);
        const mvt = q(`SELECT IFNULL(GROUP_CONCAT(CONCAT_WS('/', IFNULL(typeReglementId, 'NULL'), montantRegle) SEPARATOR ' ; '), 'aucun') FROM mvttransaction WHERE pkey = '${r.id}'`);
        const recettes = Number(q(`SELECT COUNT(*) FROM t_recettes WHERE str_REF_FACTURE = '${r.id}'`));
        const ecranTotal = r.ecranLignes.split(',').filter(Boolean).reduce((s, x) => s + Number(x.split(':')[2]), 0);
        ok(`[${mode}] vente ${n + 1} : close, lignes et quantités = saisies, montant = somme des lignes = écran = net`,
          r.c.http === 200 && v[0] === 'is_Closed' && lignesBase === attenduTxt && Number(v[1]) === Number(v[2]) && Number(v[1]) === ecranTotal && Number(v[1]) === r.c.net,
          JSON.stringify({ base: lignesBase, attendu: attenduTxt, vente: v, ecranTotal, net: r.c.net }));
        ok(`[${mode}] vente ${n + 1} : un seul règlement, un seul mouvement de caisse au net, une seule recette au plus`,
          regl === '1/' + r.c.net && mvt === '1/' + r.c.net && recettes <= 1, regl + ' | ' + mvt + ' | recettes ' + recettes);
      });
      const stockApres = P.map((x) => C.stock(x));
      ok(`[${mode}] stock de chaque produit = avant - quantités vendues`, P.every((x, i) => stockApres[i] === stockAvant[i] - vendus[i]),
        JSON.stringify({ avant: stockAvant, vendus, apres: stockApres }));
      ok(`[${mode}] aucune erreur JavaScript`, sess.erreurs.length === 0, sess.erreurs.join(' | '));
      await sess.b.close().catch(() => {});
      sess = null;
    }
    console.log('MESURES ' + JSON.stringify(mesures));
  } catch (err) {
    ok('Déroulé sans exception', false, err.stack);
  } finally {
    if (sess) { await sess.b.close().catch(() => {}); }
    C.nettoyer();
    process.exit(C.bilan() ? 1 : 0);
  }
})();
