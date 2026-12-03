/* MODIFICATION D'UNE LIGNE DE LA VENTE SANS « EN COURS DE TRAITEMENT » (retour du 02/12, cas 2 et 3).
 *
 * Vrai chemin de l'ecran, joue dans les trois modes de VENTE_EFFET_CHARGEMENT : deux produits tapes, puis clic dans
 * la cellule de la quantite (QD) du premier, nouvelle valeur, Entree ; puis la quantite servie (QS) ; puis le prix
 * unitaire si le profil peut le modifier ; enfin Entree sur le champ produit vide (net a payer).
 * A chaque modification :
 *  - rapprochement grille = base ligne par ligne (CIP, QD, QS, prix unitaire, montant), total = vente en base,
 *    net affiche = net recalcule (vente en base) ;
 *  - boite « En cours de traitement » et voile « chargement » vus en « actuel » seulement ;
 *  - pendant l'attente, aucune autre cellule ne s'ouvre (hors « actuel », ou la boite bloque deja l'ecran) ;
 *  - delai clic -> grille a jour.
 * Cas varies : quantite 1 -> 3, puis 3 -> 2, quantite servie inferieure, prix change, deux lignes de prix differents.
 * Ventes retirees par le nettoyage (marque ZZE2E).
 *   BASE=http://localhost:10090/prestige node src/test/e2e/vente/test-vente-modif-ligne-0212.js
 */
const A = require('../audits/commun');
const C = require('../ligne-comptant/commun');
const { ok, q } = A;

const MODES = (process.env.MODES || 'actuel,simple,mieux').split(',');
const PLAFOND_MS = Number(process.env.PLAFOND_MODIF_MS || 2000);

async function observer(p) {
  await p.evaluate(() => {
    window.__vu = { boite: false, voile: false };
    if (window.__obs) { return; }
    window.__obs = true;
    const tour = () => {
      if (Ext.ComponentQuery.query('messagebox').some((m) => m.isVisible() && /patienter/i.test(m.el ? m.el.dom.textContent : ''))) { window.__vu.boite = true; }
      if (Array.from(document.querySelectorAll('.x-mask-msg')).some((e) => e.offsetParent !== null && /chargement/i.test(e.textContent))) { window.__vu.voile = true; }
      requestAnimationFrame(tour);
    };
    requestAnimationFrame(tour);
  });
}

async function celluleId(p, cip, champ) {
  return p.evaluate(([g, c, f]) => {
    const grille = Ext.ComponentQuery.query(g)[0];
    const r = grille.getStore().findRecord('intCIP', c, 0, false, true, true);
    const col = grille.headerCt.getGridColumns().filter((x) => x.dataIndex === f)[0];
    if (!r || !col) { return null; }
    const cellule = grille.getView().getCell(r, col);
    cellule.dom.id = cellule.dom.id || ('e2e-modif-' + Math.random().toString(36).slice(2));
    return cellule.dom.id;
  }, [C.GRILLE, cip, champ]);
}
/* editeur reellement ouvert (l'indicateur « editing » seul peut rester vrai apres une edition terminee) */
const enEdition = (p) => p.evaluate((g) => { const e = Ext.ComponentQuery.query(g)[0].editingPlugin;
  const a = e && e.getActiveEditor ? e.getActiveEditor() : null; return !!(e && e.editing && a && a.isVisible()); }, C.GRILLE);

const ecran = (p) => p.evaluate((g) => Ext.ComponentQuery.query(g)[0].getStore().getRange()
  .map((r) => [r.get('intCIP'), r.get('intQUANTITY'), r.get('intQUANTITYSERVED'), r.get('intPRICEUNITAIR'), r.get('intPRICE')].join(':')).sort().join(','), C.GRILLE);
const base = (id) => q(`SELECT IFNULL(GROUP_CONCAT(x ORDER BY x), '') FROM (SELECT CONCAT(f.int_CIP, ':', d.int_QUANTITY, ':', d.int_QUANTITY_SERVED, ':', d.int_PRICE_UNITAIR, ':', d.int_PRICE) x`
  + ` FROM t_preenregistrement_detail d JOIN t_famille f ON f.lg_FAMILLE_ID = d.lg_FAMILLE_ID WHERE d.lg_PREENREGISTREMENT_ID = '${id}') t`);
const netAffiche = (p) => p.evaluate(() => { const n = Ext.ComponentQuery.query('doventemanager #contenu #montantNet')[0];
  return n ? Number(String(n.getValue()).replace(/\D/g, '')) : null; });

/* clic dans la cellule, valeur tapee, Entree ; essai d'ouvrir une autre cellule pendant l'attente */
async function modifier(p, mode, cip, champ, valeur, autreCip) {
  const id = await celluleId(p, cip, champ);
  if (!id) { return { editable: false }; }
  if (!await p.click('#' + id, { timeout: 5000 }).then(() => true).catch(() => false)) { return { editable: false }; }
  await p.waitForTimeout(400);
  if (!await enEdition(p)) { return { editable: false }; }
  await p.evaluate(() => { window.__vu = { boite: false, voile: false }; });
  await p.keyboard.press('Control+A');
  await p.keyboard.type(String(valeur), { delay: 20 });
  const avant = await ecran(p);
  const rep = p.waitForResponse((r) => /\/vente\/update\/item/.test(r.url()), { timeout: 30000 });
  const t0 = Date.now();
  await p.keyboard.press('Enter');
  /* pendant l'attente : tentative d'ouvrir la cellule QD de l'autre ligne (aucun effet si la boite est montree) */
  let autreOuverte = false;
  const idAutre = await celluleId(p, autreCip, 'intQUANTITY');
  if (idAutre) {
    /* jugé dans la page : un editeur ouvert alors que la grille est encore en attente (la reponse n'est pas traitee) */
    autreOuverte = await p.evaluate(([x, g]) => new Promise((fin) => {
      const el = document.getElementById(x), grille = Ext.ComponentQuery.query(g)[0];
      ['mousedown', 'mouseup', 'click'].forEach((t) => el && el.dispatchEvent(new MouseEvent(t, { bubbles: true })));
      setTimeout(() => { const e = grille.editingPlugin, a = e.getActiveEditor ? e.getActiveEditor() : null;
        const ouvert = !!(e.editing && a && a.isVisible() && e.context && e.context.record && e.context.record.get('intCIP') !== undefined);
        fin(ouvert && grille.hasCls('vp-attente') ? { cip: e.context.record.get('intCIP'), champ: e.context.field } : false); }, 30);
    }), [idAutre, C.GRILLE]);
    if (await enEdition(p)) { await p.keyboard.press('Escape'); }
  }
  const r = await rep;
  await p.waitForFunction(([g, a]) => { const x = Ext.ComponentQuery.query(g)[0]; return x && !x.getStore().isLoading() && x.getStore().getRange()
    .map((y) => [y.get('intCIP'), y.get('intQUANTITY'), y.get('intQUANTITYSERVED'), y.get('intPRICEUNITAIR'), y.get('intPRICE')].join(':')).sort().join(',') !== a; },
  [C.GRILLE, avant], { timeout: 5000, polling: 20 }).catch(() => {});
  const ms = Date.now() - t0;
  await p.waitForTimeout(1200);
  const vu = await p.evaluate(() => Object.assign({}, window.__vu));
  return { editable: true, http: r.status(), ms, vu, autreOuverte };
}

(async () => {
  let sess = null;
  const mesures = {};
  try {
    A.parametre('KEY_PRIX_REF_CAISSE', '0');
    A.ouvrirCaisse();
    const P = [C.produitSimple(90), C.produitSimple(91), C.produitSimple(92)];
    const CIP = P.map(C.cip);
    ok('Précondition : trois produits distincts', new Set(P.map((x) => x.id)).size === 3 && CIP.every(Boolean), CIP.join(','));
    for (const mode of MODES) {
      A.parametre('VENTE_EFFET_CHARGEMENT', mode);
      sess = await C.connecterEtOuvrirVente();
      const p = sess.p;
      await observer(p);
      mesures[mode] = [];
      await C.taperArticle(p, CIP[0]);
      await C.taperArticle(p, CIP[1]);
      const id = await C.venteCourante(p);
      C.noterVente(id);
      /* suppression d'un produit (retour du 03/12) : 3e produit ajoute puis double clic sur l'icone de suppression ;
       * une seule requete de retrait, grille = base, total = net, boite seulement en « actuel » */
      await C.taperArticle(p, CIP[2]);
      const idSuppr = await p.evaluate(([g, c]) => { const x = Ext.ComponentQuery.query(g)[0];
        const r = x.getStore().findRecord('intCIP', c, 0, false, true, true); const col = x.columns.filter((k) => k.xtype === 'actioncolumn')[0];
        if (!r || !col) { return null; } const cell = x.getView().getCell(r, col); const el = cell.down('img', true) || cell.dom;
        el.id = el.id || ('e2e-suppr-' + Math.random().toString(36).slice(2)); return el.id; }, [C.GRILLE, CIP[2]]);
      const retraits = [];
      const ecoute = (r) => { if (/remove\/vno\/item\//.test(r.url())) { retraits.push(r.url()); } };
      p.on('request', ecoute);
      await p.evaluate(() => { window.__vu = { boite: false, voile: false }; });
      const avantSuppr = await ecran(p);
      const tS = Date.now();
      await p.dblclick('#' + idSuppr, { timeout: 5000 }).catch(() => p.click('#' + idSuppr, { force: true }));
      await p.waitForFunction(([g, c]) => { const x = Ext.ComponentQuery.query(g)[0]; return x && !x.getStore().isLoading() && !x.getStore().findRecord('intCIP', c, 0, false, true, true); },
        [C.GRILLE, CIP[2]], { timeout: 30000, polling: 20 }).catch(() => {});
      const msSuppr = Date.now() - tS;
      await p.waitForTimeout(1500);
      p.off('request', ecoute);
      for (let i = 0; i < 3 && await C.vues.texteMessage(p).catch(() => null); i++) { await C.vues.repondre(p, 'ok').catch(() => {}); await p.waitForTimeout(500); }
      const vuSuppr = await p.evaluate(() => Object.assign({}, window.__vu));
      const eS = await ecran(p), bS = base(id);
      const totalS = Number(q(`SELECT int_PRICE FROM t_preenregistrement WHERE lg_PREENREGISTREMENT_ID = '${id}'`));
      const netS = await netAffiche(p);
      ok(`[${mode}] suppression : produit retiré, grille = base ligne par ligne, net affiché = total en base`,
        eS === bS && eS.indexOf(CIP[2] + ':') < 0 && avantSuppr.indexOf(CIP[2] + ':') >= 0 && netS === totalS, JSON.stringify({ eS, bS, totalS, netS }));
      ok(`[${mode}] suppression : une seule requête de retrait malgré le double clic`, retraits.length === 1, String(retraits.length));
      ok(`[${mode}] suppression : boîte d'attente ${mode === 'actuel' ? 'montrée' : 'absente'}${mode === 'actuel' ? '' : ', aucun voile'}`,
        mode === 'actuel' ? vuSuppr.boite === true : (vuSuppr.boite === false && vuSuppr.voile === false), JSON.stringify(vuSuppr));
      ok(`[${mode}] suppression : grille à jour en moins de ${PLAFOND_MS} ms`, msSuppr <= PLAFOND_MS, String(msSuppr));
      mesures[mode].push(msSuppr);


      /* QS en dernier : une quantite servie inferieure ouvre le cadre du client, qui recouvre la grille */
      const cas = [['intQUANTITY', 3, 'QD 1 -> 3'], ['intQUANTITY', 2, 'QD 3 -> 2'], ['intPRICEUNITAIR', 1234, 'prix unitaire 1234'],
        ['intQUANTITYSERVED', 1, 'QS 2 -> 1']];
      const prixModifiable = await p.evaluate(() => !!testextjs.app.getController('VenteCtr').canModifyPu);
      for (const [champ, valeur, quoi] of cas) {
        if (champ === 'intPRICEUNITAIR' && !prixModifiable) { console.log(`NOTE  [${mode}] ${quoi} : profil sans droit de modifier le prix, cas sauté`); continue; }
        const m = await modifier(p, mode, CIP[0], champ, valeur, CIP[1]);
        if (!m.editable) { console.log(`NOTE  [${mode}] ${quoi} : cellule non modifiable pour ce profil`); continue; }
        mesures[mode].push(m.ms);
        const avis = await C.vues.texteMessage(p).catch(() => null);
        if (avis) { console.log(`NOTE  [${mode}] ${quoi} : message « ${String(avis).slice(0, 200)} »`); }
        if (avis && /autoris/i.test(avis)) {
          await C.vues.repondre(p, 'ok').catch(() => {});
          await p.waitForTimeout(800);
          console.log(`NOTE  [${mode}] ${quoi} : refusé par le serveur pour ce profil, cas sauté`);
          continue;
        }
        for (let i = 0; i < 3 && await C.vues.texteMessage(p).catch(() => null); i++) { await C.vues.repondre(p, 'ok').catch(() => {}); await p.waitForTimeout(500); }
        await p.waitForTimeout(800);
        const e = await ecran(p), b = base(id);
        const total = Number(q(`SELECT int_PRICE FROM t_preenregistrement WHERE lg_PREENREGISTREMENT_ID = '${id}'`));
        const somme = Number(q(`SELECT IFNULL(SUM(int_PRICE), 0) FROM t_preenregistrement_detail WHERE lg_PREENREGISTREMENT_ID = '${id}'`));
        const net = await netAffiche(p);
        ok(`[${mode}] ${quoi} : grille = base ligne par ligne, total = somme des lignes, net affiché = total`,
          m.http === 200 && e === b && total === somme && net === total, JSON.stringify({ e, b, total, somme, net }));
        const boite = mode === 'actuel';
        ok(`[${mode}] ${quoi} : boîte d'attente ${boite ? 'montrée' : 'absente'}${boite ? '' : ', aucun voile'}`,
          m.vu.boite === boite && (boite || !m.vu.voile), JSON.stringify(m.vu));
        ok(`[${mode}] ${quoi} : aucune autre cellule ouverte pendant l'attente`, !m.autreOuverte || mode === 'actuel', JSON.stringify(m.autreOuverte));
        ok(`[${mode}] ${quoi} : grille à jour en moins de ${PLAFOND_MS} ms`, m.ms <= PLAFOND_MS, String(m.ms));
      }
      /* Entree sur le champ produit vide : curseur dans « montant recu », net = vente en base */
      /* le cadre du client (ouvert par QS < QD) peut recouvrir le champ : clic, sinon focus comme la touche Tab */
      if (!await C.vues.cliquer(p, C.CHAMP_PRODUIT).then(() => true).catch(() => false)) {
        console.log(`NOTE  [${mode}] champ produit recouvert apres QS < QD : focus donne au clavier`);
        await p.evaluate((s) => { Ext.ComponentQuery.query(s)[0].focus(); }, C.CHAMP_PRODUIT);
        await p.waitForTimeout(300);
      }
      await p.keyboard.press('Control+A');
      await p.keyboard.press('Delete');
      await p.evaluate(() => { window.__vu = { boite: false, voile: false }; });
      await p.keyboard.press('Enter');
      const focus = await p.waitForFunction(() => { const f = Ext.ComponentQuery.query('doventemanager #contenu #montantRecu')[0];
        return f && f.inputEl && document.activeElement === f.inputEl.dom; }, null, { timeout: 5000, polling: 20 }).then(() => true).catch(() => false);
      const vuNet = await p.evaluate(() => Object.assign({}, window.__vu));
      const total = Number(q(`SELECT int_PRICE FROM t_preenregistrement WHERE lg_PREENREGISTREMENT_ID = '${id}'`));
      ok(`[${mode}] net à payer : curseur dans « montant reçu », net = vente en base, boîte ${mode === 'actuel' ? 'montrée' : 'absente'}`,
        focus && (await netAffiche(p)) === total && vuNet.boite === (mode === 'actuel'), JSON.stringify({ focus, vuNet, total }));
      ok(`[${mode}] aucune erreur JavaScript`, sess.erreurs.length === 0, sess.erreurs.join(' | '));
      await sess.b.close().catch(() => {});
      sess = null;
    }
    console.log('MESURES ' + JSON.stringify(mesures));
  } catch (err) {
    ok('Déroulé sans exception', false, err.stack);
  } finally {
    if (sess) { await sess.b.close().catch(() => {}); }
    A.nettoyer();
    process.exit(A.bilan() ? 1 : 0);
  }
})();
