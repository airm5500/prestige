/* PLAN DU 11/12, POINT 4 : RECHERCHES DU MENU SERVICE CLIENT, NI ESPACE NI « - », « * », « + » EN TETE DU TEXTE.
 *
 * Reponse de l'utilisateur : « Toutes les recherches ». Par le vrai chemin (menu, bouton d'ajout, clic dans le champ,
 * frappe au clavier, collage), dans chaque ecran : vente (Ventes > nouvelle vente), pre-vente, vente depot, proforma,
 * analyse posologie, contre-indications (filtre et article d'une regle), interactions, registre des produits rates
 * (filtre et saisie d'une demande) ; en plus, la vente en depot des extensions (GESTION DES TIERS-PAYANTS), qui reprend
 * le meme champ que la vente.
 * Pour chaque champ :
 *  - frappe « ␣-*+MOT » : le champ montre « MOT » ;
 *  - collage « ␣␣+ MOT » : le champ montre « MOT » ;
 *  - signes seuls « + - * » : le champ reste vide ;
 *  - signes apres le premier caractere gardes : « MOT -1 » reste tel quel ;
 *  - liste deroulante (recherche distante) : aucune requete partie avec un signe en tete, une requete partie avec
 *    « MOT », et la liste affichee = la reponse du serveur pour « MOT » (rapprochement, ligne par ligne).
 * Ergonomie : chaque champ visible et cliquable a 1280 x 600 (c'est lui qui recoit le clic).
 * Gestes prealables comme a l'ecran : depot choisi (vente depot, extensions), client cherche (proforma). La base de
 * travail n'a pas toujours de depot ni de client d'essai : un depot (« E2E-SSE-DEPOT ») et un client fictif
 * (« E2ESSIGNE ») sont poses avant et retires a la fin ; aucun client reel n'est lu.
 * Rien n'est enregistre : aucune vente, aucune regle, aucune demande (bilan compte avant / apres).
 */
const { chromium } = require('playwright-core');
const ENV_E2E = require('../outils/poste');
const { execFileSync } = require('child_process');
const { connexion, ouvrirMenu, cliquer, choisir } = require('../outils/vues');
const res = [];
function ok(n, c, d) { res.push({ n, c: !!c }); console.log((c ? 'PASS' : 'FAIL') + '  ' + n + (d !== undefined ? '  [' + String(d).slice(0, 400) + ']' : '')); }
const q = (s) => execFileSync('mariadb', [...ENV_E2E.MARIADB, '--default-character-set=utf8mb4', ENV_E2E.BASE, '-sN', '-e', s], { encoding: 'utf8' }).replace(/\r/g, '').trim();

/* mot de recherche : debut de nom de produit le plus frequent (4 lettres) */
const MOT_PRODUIT = q("SELECT LEFT(str_DESCRIPTION, 4) m FROM t_famille WHERE str_STATUT = 'enable' AND str_DESCRIPTION REGEXP '^[A-Z]{4}' GROUP BY m ORDER BY COUNT(*) DESC LIMIT 1");
const SIGNE = /^[\s\-*+]/;
const bilan = () => q("SELECT CONCAT_WS('|', (SELECT COUNT(*) FROM t_preenregistrement), (SELECT COUNT(*) FROM t_preenregistrement_detail),"
  + " (SELECT COUNT(*) FROM t_vente_ratee), (SELECT COUNT(*) FROM t_contre_indication_regle))");

const CLIENT = 'E2E-SSE-CL', DEPOT = 'E2E-SSE-DEPOT';
const retirerEssai = () => { q(`DELETE FROM t_client WHERE lg_CLIENT_ID = '${CLIENT}'`); q(`DELETE FROM t_emplacement WHERE lg_EMPLACEMENT_ID = '${DEPOT}'`); };
function poserEssai() {
  retirerEssai();
  q(`INSERT INTO t_client (lg_CLIENT_ID, str_FIRST_NAME, str_LAST_NAME, lg_TYPE_CLIENT_ID, str_STATUT, dt_CREATED) VALUES ('${CLIENT}', 'E2ESSIGNE', 'ESSAI', '6', 'enable', NOW())`);
  if (q("SELECT COUNT(*) FROM t_emplacement WHERE lg_EMPLACEMENT_ID <> '1' AND str_STATUT = 'enable' AND lg_TYPEDEPOT_ID = '2'") === '0') {
    q(`INSERT INTO t_emplacement (lg_EMPLACEMENT_ID, lg_COMPTE_CLIENT_ID, str_NAME, str_DESCRIPTION, str_LOCALITE, str_FIRST_NAME, str_LAST_NAME,
       str_PHONE, dt_CREATED, dt_UPDATED, str_STATUT, lg_TYPEDEPOT_ID, bool_SAME_LOCATION) SELECT '${DEPOT}', lg_COMPTE_CLIENT_ID, 'DEPOT E2E SIGNE',
       'E2E', 'ABOBO', 'ESSAI', 'Depot', '0700000000', NOW(), NOW(), 'enable', '2', 0 FROM t_compte_client cc
       WHERE EXISTS (SELECT 1 FROM t_client c WHERE c.lg_CLIENT_ID = cc.lg_CLIENT_ID AND c.str_STATUT = 'enable') LIMIT 1`);
  }
}
const clientProforma = async (p) => {
  await cliquer(p, 'doDevis #contenu #clientSearchTextField');
  await p.keyboard.type('E2ESSIGNE'); await p.keyboard.press('Enter');
  await p.waitForFunction(() => !!testextjs.app.getController('DevisCtr').client, null, { timeout: 15000 });
};
const assurance = async (p) => {
  await p.locator('text=/^\\s*Assurance\\s*$/').filter({ visible: true }).first().click();
  await p.waitForTimeout(1500);
};
const PRODUIT_VENTE = (x) => `${x} #contenu [xtype=fieldcontainer] #produit`;
const ECRANS = [
  { nom: 'Vente', menu: ['SERVICE CLIENT', 'Ventes'], ajout: 'cloturerventemanager #addBtn',
    champs: [{ nom: 'produit', sel: PRODUIT_VENTE('doventemanager'), url: /\/vente\/search/ }, { nom: 'recherche des lignes', sel: 'doventemanager #query', url: /\/vente\/deatails/, param: 'query', filtre: true },
      /* parcours ordonnance : ouvert comme a la validation quand le serveur reclame le medecin (meme appel que
         retours/test-point4-ordonnance.js) ; aucun client ni medecin n'est choisi, rien n'est ecrit */
      { nom: 'client du parcours ordonnance', sel: 'ordonnanceparcours #rechercheClient', url: /\/client\/lambda/, param: 'query', filtre: true, sansEntree: true, mot: 'ZZQX',
        avant: (p) => p.evaluate(() => testextjs.app.getController('VenteCtr').ouvrirParcoursOrdonnance()) },
      { nom: 'médecin du parcours ordonnance', sel: 'ordonnanceparcours #rechercheMedecin', url: /\/medecin\/medecins/, param: 'query', filtre: true, sansEntree: true, mot: 'ZZQX',
        avant: (p) => p.evaluate(() => Ext.ComponentQuery.query('ordonnanceparcours')[0].allerAuVolet(1)) },
      { nom: 'médecin (fenêtre de choix)', sel: 'medecin #queryMedecin', url: /\/medecin\/medecins/, param: 'query', filtre: true, sansEntree: true, mot: 'ZZQX',
        avant: async (p) => { await p.evaluate(() => Ext.ComponentQuery.query('ordonnanceparcours').forEach((f) => f.close())); await p.evaluate(() => testextjs.app.getController('VenteCtr').showMedicinWindow()); } },
      /* recherche du client : vente assurance (choix du type au clic), Entree non pressee (elle ouvrirait la liste des clients) */
      /* fenetre de choix du client comptant (Codex, 3e retour) */
      { nom: 'client comptant (fenêtre de choix)', sel: 'clientLambda #queryClientLambda', url: /\/client\/lambda/, param: 'query', filtre: true, mot: 'ZZQX',
        avant: async (p) => { await p.evaluate(() => Ext.ComponentQuery.query('medecin').forEach((f) => f.close())); await p.evaluate(() => testextjs.app.getController('VenteCtr').openClientLambdaSearchWindow()); } },
      { nom: 'client', sel: 'doventemanager #contenu #clientSearchTextField', mot: 'ZZQX', avant: async (p) => { await p.evaluate(() => Ext.ComponentQuery.query('clientLambda').forEach((f) => f.close())); await assurance(p); } }] },
  { nom: 'Pré-vente', menu: ['SERVICE CLIENT', 'Pre-vente'], ajout: 'preenregistrementmanager #addBtn',
    champs: [{ nom: 'produit', sel: PRODUIT_VENTE('doventemanager'), url: /\/vente\/search/ }, { nom: 'recherche des lignes', sel: 'doventemanager #query', url: /\/vente\/deatails/, param: 'query', filtre: true }] },
  { nom: 'Vente dépôt', menu: ['SERVICE CLIENT', 'Vente dépôt'], ajout: 'ventedepot #addBtn',
    champs: [{ nom: 'produit', sel: PRODUIT_VENTE('addventedepotbis'), url: /\/vente\/search/, avant: (p) => choisir(p, 'addventedepotbis #typeVente', 0) }, { nom: 'recherche des lignes', sel: 'addventedepotbis #query', url: /\/vente\/deatails/, param: 'query', filtre: true },
      /* parcours ordonnance du depot (Codex, 3e retour) : ouvert comme a la validation ; rien n'est choisi */
      { nom: 'client du parcours ordonnance', sel: 'ordonnanceparcoursdepot #rechercheClient', url: /\/client\/lambda/, param: 'query', filtre: true, sansEntree: true, mot: 'ZZQX',
        avant: (p) => p.evaluate(() => { const f = testextjs.app.getController('VenteEnDepotCtr').ouvrirParcoursOrdonnance(); const w = Ext.ComponentQuery.query('ordonnanceparcoursdepot')[0]; w.allerAuVolet(0); }) },
      { nom: 'médecin du parcours ordonnance', sel: 'ordonnanceparcoursdepot #rechercheMedecin', url: /\/medecin\/medecins/, param: 'query', filtre: true, sansEntree: true, mot: 'ZZQX',
        avant: (p) => p.evaluate(() => Ext.ComponentQuery.query('ordonnanceparcoursdepot')[0].allerAuVolet(1)) }] },
  { nom: 'Proforma', menu: ['SERVICE CLIENT', 'Proforma'], ajout: 'devismanager #addBtn',
    champs: [{ nom: 'produit', sel: PRODUIT_VENTE('doDevis'), url: /\/vente\/search/, avant: clientProforma }, { nom: 'recherche des lignes', sel: 'doDevis #query', url: /\/vente\/deatails/, param: 'query', filtre: true }] },
  { nom: 'Analyse posologie', menu: ['SERVICE CLIENT', 'Analyse Posologie'],
    champs: [{ nom: 'produit', sel: 'pososmanager #produit', url: /\/vente\/search/ }] },
  { nom: 'Contre-indications', menu: ['SERVICE CLIENT', 'Contre-indications'],
    champs: [{ nom: 'filtre', sel: 'contreindications #ciFiltre' },
      { nom: 'DCI d\'une règle', sel: 'contreindications #ciDci', url: /\/common\/dcis/, peutEtreVide: true, avant: (p) => choisir(p, 'contreindications combo[name=typeCible]', 1) },
      { nom: 'article d\'une règle', sel: 'contreindications #ciArticle', url: /\/produit-search\/produits/, avant: (p) => choisir(p, 'contreindications combo[name=typeCible]', 2) }] },
  { nom: 'Interactions', menu: ['SERVICE CLIENT', 'Interactions'], champs: [{ nom: 'filtre', sel: 'interactionsmedicaments #itFiltre', url: /\/interactions\/couples/, param: 'texte', filtre: true }] },
  { nom: 'Produits ratés', menu: ['SERVICE CLIENT', 'Registre des produits ratés'],
    champs: [{ nom: 'filtre produit', sel: 'ventesrateesmanager #filtreProduit', url: /\/ventes-ratees\/recherche/, param: 'produit', filtre: true },
      { nom: 'produit demandé (saisie)', sel: 'window combobox[queryParam=q]', url: /\/ventes-ratees\/produits/, avant: (p) => cliquer(p, 'ventesrateesmanager #btnNouvelle') }] },
  { nom: 'Journal des ventes en saisie', menu: ['SERVICE CLIENT', 'Journal des ventes en saisie'],
    champs: [{ nom: 'filtre motif', sel: 'journalsaisievente #jsvMotif', url: /\/vente-saisie\/journal\?/, param: 'motif', filtre: true, mot: 'ZZQX' }] },
  { nom: 'Historique ordonnancier', menu: ['SERVICE CLIENT', 'Historique ordonnancier'],
    champs: [{ nom: 'filtre produit', sel: 'historiqueordonnancier #hoProduit', url: /\/historique-ordonnancier/, param: 'produit', filtre: true }] },
  { nom: 'Vente en dépôt (extensions)', menu: ['GESTION DES TIERS-PAYANTS', 'Gestion depots extensions'],
    champs: [{ nom: 'produit', sel: 'depotextension doventeendepot #contenu [xtype=fieldcontainer] #produit', url: /\/vente\/search/,
      avant: (p) => choisir(p, 'depotextension #depotEcran', 0), peutEtreVide: true },
      { nom: 'recherche des lignes', sel: 'depotextension doventeendepot #query', url: /\/vente\/deatails/, param: 'query', filtre: true }] },
];

(async () => {
  ok('Précondition : mot de recherche tiré de la base', /^[A-Z]{4}$/.test(MOT_PRODUIT), MOT_PRODUIT);
  const avant = bilan();
  poserEssai();
  const b = await ENV_E2E.lancer(chromium);
  const erreurs = [], dialogues = [];
  try {
    for (const E of ECRANS) {
      /* un contexte par ecran : une session neuve, comme un poste qui ouvre l'ecran */
      const ctx = await b.newContext({ viewport: { width: 1280, height: 600 } });
      const p = await ctx.newPage();
      p.on('pageerror', (e) => erreurs.push(E.nom + ' : ' + e.message));
      p.on('dialog', (d) => { dialogues.push(d.message()); d.dismiss().catch(() => {}); });
      const requetes = [];
      p.on('request', (r) => requetes.push(r.url()));
      try {
        await connexion(p, ENV_E2E.LOGIN, 'e2etest');
        await ouvrirMenu(p, E.menu[0], E.menu[1]);
        if (E.ajout) {
          await p.waitForFunction((r) => Ext.ComponentQuery.query(r).some((x) => x.isVisible(true)), E.ajout, { timeout: 60000 });
          await cliquer(p, E.ajout);
        }
        for (const C of E.champs) {
          const T = `${E.nom}, ${C.nom}`;
          /* clients et medecins : mot d'essai sans correspondance, aucun nom n'est lu */
          const MOT = C.mot || MOT_PRODUIT;
          if (C.avant) {
            await p.waitForTimeout(1200);
            await C.avant(p);
          }
          await p.waitForFunction((r) => Ext.ComponentQuery.query(r).some((x) => x.isVisible(true) && x.inputEl), C.sel, { timeout: 60000 });
          await p.waitForTimeout(1200);
          const id = await p.evaluate((r) => Ext.ComponentQuery.query(r).filter((x) => x.isVisible(true))[0].inputEl.dom.id, C.sel);
          const valeur = () => p.evaluate((i) => document.getElementById(i).value, id);
          const vider = async () => { await p.click('#' + id); await p.keyboard.press('Control+A'); await p.keyboard.press('Backspace'); await p.waitForTimeout(300); };
          /* ergonomie : le champ recoit le clic a 1280 x 600 */
          const libre = await p.evaluate((i) => { const e = document.getElementById(i), r = e.getBoundingClientRect(); const x = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2);
            return x === e && r.bottom <= window.innerHeight && r.right <= window.innerWidth; }, id);
          ok(`${T} : champ visible et cliquable à 1280 × 600`, libre);

          await vider();
          const n0 = requetes.length;
          await p.keyboard.type(' -*+' + MOT, { delay: 60 });
          /* filtre d'une liste : Entree lance la recherche, comme a l'ecran */
          if (C.filtre && !C.sansEntree) { await p.waitForTimeout(600); await p.keyboard.press('Enter'); }
          await p.waitForTimeout(2500);
          ok(`${T} : frappe « ␣-*+${MOT} » → « ${MOT} »`, (await valeur()) === MOT, JSON.stringify(await valeur()));
          if (C.url) {
            const parties = requetes.slice(n0).filter((u) => C.url.test(u)).map((u) => { const s = new URL(u).searchParams; return C.param ? s.get(C.param) : (s.get('query') !== null ? s.get('query') : s.get('q')); });
            ok(`${T} : aucune recherche envoyée avec un signe en tête, une recherche envoyée avec « ${MOT} »`, parties.length > 0 && parties.every((x) => !SIGNE.test(x || '')) && parties.includes(MOT), JSON.stringify(parties));
          }
          if (C.url && !C.filtre) {
            /* rapprochement : liste affichee = reponse du serveur pour MOT */
            const ecran = await p.evaluate((r) => { const c = Ext.ComponentQuery.query(r).filter((x) => x.isVisible(true))[0];
              const pk = c.getPicker(); const items = pk && pk.rendered ? Array.from(pk.getEl().dom.querySelectorAll('.x-boundlist-item')).map((e) => e.textContent.trim()) : [];
              return { items, ids: c.getStore().getRange().map((x) => x.get(c.valueField)), url: c.getStore().getProxy().url, param: c.queryParam, limite: c.pageSize || 0 }; }, C.sel);
            const derniere = requetes.slice(n0).filter((u) => C.url.test(u)).pop();
            const serveur = derniere ? await p.evaluate(async (u) => { const r = await fetch(u); const j = await r.json().catch(() => ({})); return (j.data || j.results || j.root || []); }, derniere) : [];
            const cle = await p.evaluate((r) => Ext.ComponentQuery.query(r).filter((x) => x.isVisible(true))[0].valueField, C.sel);
            ok(`${T} : liste affichée = réponse du serveur pour « ${MOT} », ligne par ligne (${ecran.ids.length})`,
              (ecran.ids.length > 0 || C.peutEtreVide) && JSON.stringify(ecran.ids) === JSON.stringify(serveur.map((x) => x[cle])) && ecran.items.length === ecran.ids.length,
              JSON.stringify(ecran.ids.slice(0, 3)) + ' / ' + JSON.stringify(serveur.slice(0, 3).map((x) => x[cle])) + ' / ' + ecran.items.length);
            await p.keyboard.press('Escape');
          }

          /* collage : le texte arrive d'un coup (evenement input) */
          await vider();
          await p.fill('#' + id, '  + ' + MOT);
          await p.waitForTimeout(800);
          ok(`${T} : collage « ␣␣+␣${MOT} » → « ${MOT} »`, (await valeur()) === MOT, JSON.stringify(await valeur()));
          if (C.url && !C.filtre) { await p.keyboard.press('Escape'); }

          /* signes seuls : rien ne reste, rien ne part */
          await vider();
          const n1 = requetes.length;
          await p.keyboard.type('+ - *', { delay: 60 });
          if (C.filtre && !C.sansEntree) { await p.waitForTimeout(600); await p.keyboard.press('Enter'); }
          await p.waitForTimeout(1500);
          const lire = (u) => { const x = new URL(u).searchParams; return C.param ? x.get(C.param) : (x.get('query') !== null ? x.get('query') : x.get('q')); };
          const parties = C.url ? requetes.slice(n1).filter((u) => C.url.test(u)).map(lire) : [];
          /* liste deroulante : aucune recherche ; filtre lance par Entree : la recherche part vide, jamais avec un signe */
          ok(`${T} : signes seuls « + - * » → champ vide, ${C.filtre ? 'recherche lancée sans signe' : 'aucune recherche'}`,
            (await valeur()) === '' && (C.filtre ? parties.every((x) => !SIGNE.test(x || '')) : parties.length === 0), JSON.stringify(await valeur()) + ' ' + JSON.stringify(parties));

          /* signes apres le premier caractere : gardes */
          await vider();
          await p.keyboard.type(MOT + ' -1', { delay: 60 });
          await p.waitForTimeout(1500);
          ok(`${T} : « ${MOT} -1 » gardé tel quel (signes permis après le premier caractère)`, (await valeur()) === MOT + ' -1', JSON.stringify(await valeur()));
          if (C.url && !C.filtre) { await p.keyboard.press('Escape'); }
          await vider();
        }
      } catch (x) {
        ok(`${E.nom} : parcours sans exception`, false, x.stack);
      }
      await ctx.close();
    }
    ok('Aucune erreur JavaScript, aucune fenêtre du navigateur', erreurs.length === 0 && dialogues.length === 0, erreurs.concat(dialogues).join(' | '));
  } finally {
    await b.close();
    retirerEssai();
  }
  ok('Client et dépôt d\'essai retirés', q(`SELECT COUNT(*) FROM t_client WHERE lg_CLIENT_ID = '${CLIENT}'`) === '0' && q(`SELECT COUNT(*) FROM t_emplacement WHERE lg_EMPLACEMENT_ID = '${DEPOT}'`) === '0');
  ok('Bilan : aucune vente, ligne, demande ni règle enregistrée', bilan() === avant, bilan() + ' / ' + avant);
  const n = res.filter((r) => r.c).length;
  console.log('\n' + n + '/' + res.length + ' PASS');
  process.exit(n === res.length ? 0 : 1);
})();
