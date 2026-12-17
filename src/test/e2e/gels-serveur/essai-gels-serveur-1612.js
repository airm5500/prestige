/* GELS DU POSTE SERVEUR DE SANWI : ESSAI COMPARATIF (16/12).
 *
 * Constat du 15/12 (docs/notices/analyse-officines-1612, rapport Sanwi) : seul le navigateur du poste SERVEUR, ou la
 * vendeuse est sur l'ecran de vente, gele (425 gels de 1 a 3 s), et seulement pendant que le comptable ouvre des ecrans
 * lourds sur un autre poste : liste des ventes (ventemanager), recherche de la reserve (listArticles a chaque frappe),
 * balance des ventes sur l'annee. La part serveur des appels de la vendeuse reste a 70 ms.
 *
 * Un passage :
 *  - la VENDEUSE (Firefox avec fenetre, comme a Sanwi) enchaine des ventes au comptant au clavier pendant toute la
 *    duree : CIP tape dans « Produit », Entree, quantite, Entree, 1 a 4 lignes ; Entree sur « Produit » vide (net),
 *    montant recu tape, Entree (cloture) ; « Imprimer le ticket ? » Non ; pause de client, vente suivante ;
 *  - phase TEMOIN (TEMOIN_MIN minutes) : la vendeuse seule ;
 *  - phase COMPTABLE (COMPTABLE_MIN minutes) : un second navigateur (Chromium sans fenetre, sur le meme Payara) fait
 *    en boucle : liste des ventes terminees depuis le 1er janvier (et pages suivantes), recherches tapees dans l'ecran
 *    de la reserve (une recherche par mot, lettre a lettre), balance des ventes du 1er janvier a ce jour.
 *
 * Mesures dans la page de la vendeuse, identiques pour toutes les versions (posees avant les scripts de Prestige) :
 *  - battement de 10 ms : tout ecart de plus de 60 ms est un temps ou le fil principal n'a pas tourne ; un GEL REEL est
 *    un ecart d'au moins 1 050 ms, page visible (meme seuil que le rapport) ;
 *  - images : ecart entre deux requestAnimationFrame de plus de 200 ms ;
 *  - delai de frappe : touche -> image dessinee apres l'evenement input ;
 *  - durees des operations : ajout (Entree de la quantite -> ligne dans la grille), net (Entree sur « Produit » vide
 *    -> curseur dans le montant recu), cloture (Entree -> reponse du serveur et grille videe), avec la part serveur
 *    (duree de la requete vue par le navigateur).
 * La sonde des gels de Prestige reste active (SONDE_GELS_ACTIF = 1), comme a Sanwi.
 *
 * Sortie : SORTIE (JSON) avec tous les evenements horodates (Date.now()), les PID des navigateurs lances et les bornes
 * des phases ; le releve systeme (releve-systeme.ps1) est lance a cote par lancer-passage.sh et rapproche par
 * analyse-gels-serveur.js.
 *
 * Verrou : ce script n'en pose aucun ; il se lance par D:/projet/p3/avec-verrou.sh <domaine> (voir lancer-passage.sh).
 * Jeu d'essai : produits ZZAUDIT a stock force puis rendu, ventes du test retirees par A.nettoyer(), parametres remis.
 *
 *   BASE=http://localhost:17090/prestige E2E_DOMAINE=domain10 VERSION=ancien SORTIE=x.json [TEMOIN_MIN=5]
 *   [COMPTABLE_MIN=10] [APRES_MIN=0] node gels-serveur/essai-gels-serveur-1612.js
 */
process.env.E2E_CAPTURES = process.env.E2E_CAPTURES || '0'; // pas de video : elle couterait du processeur au poste
const fs = require('fs');
const { execFileSync } = require('child_process');
const G = require('../gels-vente/commun-gels');
const { PARAMS_ENVOI, controlerEnvois, lireParametres } = require('./garde-essai');
const PARAMS_SUIVIS = ['SONDE_GELS_ACTIF', 'KEY_IMPRIMER_TICKET_CAISSE'].concat(PARAMS_ENVOI);
const { A, L } = G;
const V = require('../outils/vues');
const { ok, q } = A;

const VERSION = process.env.VERSION || '?';
const SORTIE = process.env.SORTIE || 'gels-serveur-' + VERSION + '-' + Date.now() + '.json';
const TEMOIN_MIN = Number(process.env.TEMOIN_MIN || 5);
const COMPTABLE_MIN = Number(process.env.COMPTABLE_MIN || 10);
const APRES_MIN = Number(process.env.APRES_MIN || 0);
const NB_PRODUITS = Number(process.env.NB_PRODUITS || 12);
const RYTHME = Number(process.env.RYTHME || 110); // ms entre deux touches de la vendeuse
const PAUSE_CLIENT = Number(process.env.PAUSE_CLIENT || 3000);
const SANS_COMPTABLE = process.env.SANS_COMPTABLE === '1';
/* variante « coeurs partages » : masque de processeurs (ex. 0x3) impose au Firefox de la vendeuse et au Payara du domaine
   (pid dans PID_JAVA), comme sur une machine ou le travail de Payara prend le processeur du navigateur ; mysqld, commun
   a toutes les sessions, n'est pas touche. Le Payara est remis sur tous les processeurs a la fin. */
const AFFINITE = process.env.AFFINITE || '';
/* pid du Payara : PID_JAVA, sinon celui qui ecoute le port de BASE */
const PID_JAVA = Number(process.env.PID_JAVA || (() => { try { const port = (process.env.BASE || '').match(/:(\d+)\//)[1];
  const l = execFileSync('netstat', ['-ano'], { encoding: 'utf8' }).split(/\r?\n/).find((x) => /LISTENING/.test(x) && new RegExp(':' + port + '\\s').test(x));
  return l ? l.trim().split(/\s+/).pop() : 0; } catch (e) { return 0; } })());
const affinite = (liste, masque) => { if (!liste.length) { return ''; }
  try { return execFileSync('powershell', ['-NoProfile', '-Command', liste.map((x) => '$p = Get-Process -Id ' + x + ' -ErrorAction SilentlyContinue; if ($p) { $p.ProcessorAffinity = ' + masque + ' }').join('; ')
    + '; (Get-Process -Id ' + liste[0] + ').ProcessorAffinity'], { encoding: 'utf8' }).trim(); } catch (e) { return 'erreur ' + String(e.message).slice(0, 100); } };
/* masque d'affinite actuel d'un processus (rendu tel quel a la fin de la variante) */
const masqueDe = (pid) => { try { return '0x' + Number(execFileSync('powershell', ['-NoProfile', '-Command', '(Get-Process -Id ' + pid + ').ProcessorAffinity'],
  { encoding: 'utf8' }).trim()).toString(16).toUpperCase(); } catch (e) { return ''; } };
const DEBUT_ANNEE = '01/01/' + new Date().getFullYear();
const jj = (d) => String(d.getDate()).padStart(2, '0') + '/' + String(d.getMonth() + 1).padStart(2, '0') + '/' + d.getFullYear();
const MOTS_RESERVE = (process.env.MOTS_RESERVE || 'PARAC,DOLIP,AMOXI,VITAM,IBUPR,EFFER,SPASF,METRO,CIPRO,SMECT').split(',');

/* mesures posees avant les scripts de Prestige, dans chaque document */
const SONDE_ESSAI = () => {
  const g = window.__ge = { gaps: [], images: [], frappes: [], cache: 0, derniere: null };
  let dernier = performance.now();
  setInterval(() => {
    const t = performance.now(), e = t - dernier;
    if (e > 60) { if (document.visibilityState === 'visible') { g.gaps.push([Date.now(), Math.round(e - 10)]); } else { g.cache += e; } }
    dernier = t;
  }, 10);
  let img = performance.now();
  const boucle = (t) => { const e = t - img; if (e > 200 && document.visibilityState === 'visible') { g.images.push([Date.now(), Math.round(e)]); } img = t; requestAnimationFrame(boucle); };
  requestAnimationFrame(boucle);
  document.addEventListener('keydown', (e) => { if (e.key.length === 1) { g.derniere = e.timeStamp; } }, true);
  document.addEventListener('input', () => {
    const t = g.derniere; if (t === null) { return; } g.derniere = null;
    requestAnimationFrame((i) => { g.frappes.push([Date.now(), Math.round(Math.max(i, performance.now()) - t)]); });
  }, true);
};
const lireSonde = (p) => p.evaluate(() => { const g = window.__ge; if (!g) { return { gaps: [], images: [], frappes: [], cache: 0 }; }
  const r = { gaps: g.gaps.splice(0), images: g.images.splice(0), frappes: g.frappes.splice(0), cache: Math.round(g.cache) }; g.cache = 0; return r; });

/* PID des processus d'un nom (firefox.exe, chrome.exe) : ceux du navigateur lance = nouveaux apres le lancement */
const pids = (nom) => { try { return execFileSync('tasklist', ['/FI', 'IMAGENAME eq ' + nom, '/FO', 'CSV', '/NH'], { encoding: 'utf8' })
  .split(/\r?\n/).map((l) => (l.split('","')[1] || '').replace(/"/g, '')).filter((x) => /^\d+$/.test(x)).map(Number); } catch (e) { return []; } };

const BASE = process.env.BASE || 'http://localhost:8080/prestige';
async function connecter(pw, type, options, viewport, init) {
  const b = await G.ENV_E2E.lancer(type, options);
  const ctx = await b.newContext({ viewport });
  if (init) { await ctx.addInitScript(init); }
  const p = await ctx.newPage();
  const erreurs = []; p.on('pageerror', (e) => erreurs.push(String(e.message)));
  await p.goto(BASE + '/security/index.jsp?content=panelInfos.jsp&lng=fr', { waitUntil: 'domcontentloaded' });
  await p.click('#str_login'); await p.keyboard.type(G.ENV_E2E.LOGIN, { delay: 15 });
  await p.click('#str_password'); await p.keyboard.type('e2etest', { delay: 15 });
  await p.click('#login');
  await p.waitForURL('**/general/**', { timeout: 120000 });
  await p.waitForFunction(() => window.Ext && window.testextjs && testextjs.app, null, { timeout: 240000 });
  await p.waitForFunction(() => { const n = Ext.ComponentQuery.query('navigation')[0];
    return n && n.getStore().getRootNode().childNodes.length > 0 && !n.getStore().isLoading(); }, null, { timeout: 120000 });
  return { b, ctx, p, erreurs };
}

/* ecran ouvert par son menu (libelles lus dans l'arbre du menu a partir de l'identifiant de l'ecran), comme un clic */
async function ouvrir(p, ids) {
  const menu = await p.evaluate((liste) => { const racine = Ext.ComponentQuery.query('navigation')[0].getStore().getRootNode();
    for (const id of liste) { const n = racine.findChild('id', id, true); if (n) { return [n.parentNode.get('text'), n.get('text'), id]; } } return null; }, ids);
  if (!menu) { throw new Error('menu absent : ' + ids.join(', ')); }
  const texte = (h) => String(h).replace(/<[^>]*>/g, '').replace(/&nbsp;/g, ' ').trim();
  await V.ouvrirMenu(p, texte(menu[0]), texte(menu[1]));
  return menu[2];
}
/* grille presente et chargee (la grille de la balance reste masquee derriere son resume : sa visibilite n'est pas exigee) */
const sansChargement = (p, requete, ms) => p.waitForFunction((r) => { const g = Ext.ComponentQuery.query(r)[0]; return g && !g.getStore().isLoading(); },
  requete, { timeout: ms || 180000, polling: 200 });

/* ---------------------------------------------------------------- comptable */
async function comptable(p, fin, journal) {
  const pas = async (quoi, f) => {
    if (Date.now() >= fin) { return; }
    const t0 = Date.now();
    try { const d = await f(); journal.push({ t0, t1: Date.now(), quoi, ...(d || {}) }); } catch (e) {
      journal.push({ t0, t1: Date.now(), quoi, erreur: String(e.message).split('\n')[0].slice(0, 200) });
      await p.keyboard.press('Escape').catch(() => {});
    }
  };
  while (Date.now() < fin) {
    /* liste des ventes terminees depuis le 1er janvier, puis trois pages suivantes */
    await pas('ventes-ouverture', async () => { await ouvrir(p, ['ventemanager']); await sansChargement(p, 'ventemanager gridpanel'); });
    await pas('ventes-annee', async () => {
      await V.saisir(p, 'ventemanager #dtStart', DEBUT_ANNEE);
      await V.saisir(p, 'ventemanager #dtEnd', jj(new Date()));
      const rep = p.waitForResponse((r) => r.request().method() === 'GET' && /vente|preenregistrement/i.test(r.url()) && !/\.js/.test(r.url()), { timeout: 180000 });
      await V.cliquer(p, 'ventemanager #rechercher');
      const r = await rep; await sansChargement(p, 'ventemanager gridpanel');
      return { http: r.status(), total: await p.evaluate(() => Ext.ComponentQuery.query('ventemanager gridpanel')[0].getStore().getTotalCount()) };
    });
    for (let i = 0; i < 3; i++) {
      await pas('ventes-page', async () => { await V.cliquer(p, 'ventemanager pagingtoolbar #next'); await sansChargement(p, 'ventemanager gridpanel'); });
    }
    /* reserve : une recherche par mot, lettre a lettre (la liste se recharge a chaque pause de frappe) */
    await pas('reserve-ouverture', async () => { await ouvrir(p, ['reservemanager']);
      await p.waitForFunction(() => Ext.getCmp('reservemanagerID'), null, { timeout: 60000 }); await p.waitForTimeout(1500); });
    for (const mot of MOTS_RESERVE) {
      await pas('reserve-recherche', async () => {
        let appels = 0; const compter = (r) => { if (/reserve\/articles/.test(r.url())) { appels++; } };
        p.on('response', compter);
        await V.cliquer(p, 'reservemanager reservegrid #rechFld');
        await p.keyboard.press('Control+A'); await p.keyboard.press('Backspace');
        for (const c of mot) { await p.keyboard.type(c); await p.waitForTimeout(900); } // pause de lecture entre deux lettres
        await p.waitForTimeout(1500);
        await sansChargement(p, 'reservemanager reservegrid', 120000);
        p.off('response', compter);
        return { mot, appels };
      });
    }
    /* balance des ventes du 1er janvier a ce jour */
    await pas('balance-ouverture', async () => { await ouvrir(p, ['balancesalecahs', 'balancesalecash', 'balancesalecash2']);
      await sansChargement(p, 'balancesalecahs #balanceGrid'); });
    await pas('balance-annee', async () => {
      await V.saisir(p, 'balancesalecahs #dtStart', DEBUT_ANNEE);
      await V.saisir(p, 'balancesalecahs #dtEnd', jj(new Date()));
      const rep = p.waitForResponse((r) => /balancesalecash\?/.test(r.url()), { timeout: 300000 });
      await V.cliquer(p, 'balancesalecahs #rechercher');
      const r = await rep; await sansChargement(p, 'balancesalecahs #balanceGrid', 300000);
      return { http: r.status() };
    });
  }
}

/* ---------------------------------------------------------------- vendeuse */
const champProduit = (p) => p.evaluate((c) => { const x = Ext.ComponentQuery.query(c)[0]; return x ? x.getRawValue() : null; }, L.CHAMP_PRODUIT);
const curseurProduit = (p, ms) => p.waitForFunction((c) => { const x = Ext.ComponentQuery.query(c)[0];
  return x && x.inputEl && document.activeElement === x.inputEl.dom; }, L.CHAMP_PRODUIT, { timeout: ms || 15000, polling: 30 });
const nbLignes = (p) => p.evaluate((g) => { const x = Ext.ComponentQuery.query(g)[0]; return x ? x.getStore().getCount() : -1; }, L.GRILLE);
/* duree serveur d'une reponse, vue par le navigateur (envoi -> fin de reception) */
const partServeur = (r) => { try { const t = r.request().timing(); return Math.round(t.responseEnd - t.requestStart); } catch (e) { return null; } };

async function vente(p, v, produits, ops, anomalies) {
  const nL = 1 + ((v * 7) % 4);
  await curseurProduit(p, 30000).catch(async () => { await p.click(await G.selecteur(p, L.CHAMP_PRODUIT)); });
  const debut = Date.now();
  for (let i = 0; i < nL; i++) {
    const pr = produits[(v * 3 + i * 5) % produits.length];
    if (await champProduit(p)) { await p.keyboard.press('Control+A'); }
    const t0 = Date.now();
    await p.keyboard.type(pr.cip, { delay: RYTHME });
    await p.waitForFunction((c) => { const x = Ext.ComponentQuery.query(c)[0]; return x && x.isExpanded && x.getStore().getCount() === 1
      && !x.getStore().isLoading(); }, L.CHAMP_PRODUIT, { timeout: 30000, polling: 30 });
    ops.push({ t0, t1: Date.now(), op: 'liste', ms: Date.now() - t0 - RYTHME * (pr.cip.length - 1) });
    await p.waitForTimeout(150);
    await p.keyboard.press('Enter');
    await p.waitForFunction(() => { const a = document.activeElement; const c = Ext.ComponentQuery.query('doventemanager #contenu [xtype=fieldcontainer] #qtyField')[0];
      return c && c.inputEl && a === c.inputEl.dom; }, null, { timeout: 30000, polling: 20 });
    await p.waitForTimeout(200);
    await p.keyboard.press('Control+A');
    await p.keyboard.type(String(1 + ((v + i) % 3)), { delay: RYTHME });
    await p.waitForTimeout(200);
    const avant = await nbLignes(p);
    const rep = p.waitForResponse((r) => r.request().method() !== 'GET' && /\/vente\/(add|item|update)/.test(r.url()), { timeout: 60000 }).catch(() => null);
    const ta = Date.now();
    await p.keyboard.press('Enter');
    const r = await rep;
    await p.waitForFunction(([g, n]) => { const x = Ext.ComponentQuery.query(g)[0]; const c = testextjs.app.getController('VenteCtr');
      return x && x.getStore().getCount() >= n && !c.ajoutEnCours && !c.creationVenteEnCours; }, [L.GRILLE, avant + 1], { timeout: 60000, polling: 20 })
      .catch(() => anomalies.push({ v, quoi: 'ligne absente' }));
    ops.push({ t0: ta, t1: Date.now(), op: 'ajout', ms: Date.now() - ta, serveur: r ? partServeur(r) : null });
    await p.waitForTimeout(300);
  }
  L.noterVente(await L.venteCourante(p));
  /* net : Entree sur « Produit » vide */
  await curseurProduit(p, 20000).catch(async () => { await p.click(await G.selecteur(p, L.CHAMP_PRODUIT)); });
  await p.keyboard.press('Control+A'); await p.keyboard.press('Backspace');
  const dansMontant = () => p.waitForFunction(() => { const c = testextjs.app.getController('VenteCtr').getMontantRecu();
    return c && c.inputEl && document.activeElement === c.inputEl.dom; }, null, { timeout: 15000, polling: 20 }).then(() => true, () => false);
  const repNet = p.waitForResponse((r) => /\/vente\/net/.test(r.url()), { timeout: 15000 }).catch(() => null);
  const tn = Date.now();
  await p.keyboard.press('Enter');
  if (!await dansMontant()) {
    anomalies.push({ v, quoi: 'net sans effet' });
    await p.click(await G.selecteur(p, L.CHAMP_PRODUIT));
    await p.keyboard.press('Control+A'); await p.keyboard.press('Backspace'); await p.keyboard.press('Enter');
    if (!await dansMontant()) { throw new Error('vente ' + v + ' : curseur jamais dans le montant recu (' + await G.actif(p) + ')'); }
  }
  const rn = await Promise.race([repNet, new Promise((x) => setTimeout(() => x(null), 50))]);
  ops.push({ t0: tn, t1: Date.now(), op: 'net', ms: Date.now() - tn, serveur: rn ? partServeur(rn) : null });
  await p.waitForTimeout(400);
  const aPayer = await p.evaluate(() => { const c = testextjs.app.getController('VenteCtr'); const d = c.getNetAmountToPay ? c.getNetAmountToPay() : null;
    return d ? Number(d.net !== undefined ? d.net : d.montantNet) : null; });
  await p.keyboard.press('Control+A');
  await p.keyboard.type(String(aPayer && aPayer > 0 ? aPayer : 0), { delay: RYTHME });
  await p.waitForTimeout(300);
  const clot = p.waitForResponse((x) => /\/vente\/cloturer\/vno/.test(x.url()), { timeout: 90000 });
  const tc = Date.now();
  await p.keyboard.press('Enter');
  const rc = await clot;
  for (let i = 0; i < 40; i++) {
    const m = await V.texteMessage(p).catch(() => '');
    if (m && /imprimer le ticket/i.test(m)) { await V.repondre(p, 'no'); break; }
    if (m) { anomalies.push({ v, quoi: 'message', m: m.slice(0, 120) }); await V.repondre(p, 'ok').catch(() => V.repondre(p, 'no')).catch(() => {}); break; }
    await p.waitForTimeout(100);
  }
  await p.waitForFunction((g) => { const x = Ext.ComponentQuery.query(g)[0]; return x && x.getStore().getCount() === 0; }, L.GRILLE, { timeout: 30000 })
    .catch(() => anomalies.push({ v, quoi: 'grille non videe' }));
  ops.push({ t0: tc, t1: Date.now(), op: 'cloture', ms: Date.now() - tc, serveur: partServeur(rc), http: rc.status() });
  ops.push({ t0: debut, t1: Date.now(), op: 'vente', ms: Date.now() - debut, lignes: nL });
}

(async () => {
  const pw = require('playwright-core');
  const res = { version: VERSION, base: BASE, debut: Date.now(), phases: {}, ventes: 0, ops: [], gaps: [], images: [], frappes: [], cacheMs: 0,
    comptable: [], anomalies: [], pids: {}, erreurs: [] };
  const ecrire = () => fs.writeFileSync(SORTIE, JSON.stringify(res));
  let vend = null, comp = null, paramsAvant = null, javaAvant = '';
  try {
    ok('Precondition : caisse ouverte pour le compte d\'essai',
      q("SELECT COUNT(*) FROM t_resume_caisse r JOIN t_user u ON u.lg_USER_ID = r.lg_USER_ID WHERE u.str_LOGIN = '"
        + G.ENV_E2E.LOGIN + "' AND r.str_STATUT = 'is_Using'") !== '0');
    /* aucun envoi reel pendant l'essai ; la sonde de Prestige active comme a Sanwi */
    paramsAvant = lireParametres(q, PARAMS_SUIVIS);
    A.parametre('SONDE_GELS_ACTIF', '1');
    /* aucune impression reelle (l'imprimante par defaut du poste est une imprimante de tickets) : la question
       « Imprimer le ticket ? » est posee et la vendeuse repond Non, dans toutes les versions */
    A.parametre('KEY_IMPRIMER_TICKET_CAISSE', '1');
    PARAMS_ENVOI.forEach((k) => A.parametre(k, '0'));
    /* garde bloquante : un envoi encore actif ou une impression sans question arrete l'essai avant toute vente */
    controlerEnvois(q, ok);
    const produits = Array.from({ length: NB_PRODUITS }, (_, i) => A.produit(130 + i, 2000, " AND f.int_PRICE BETWEEN 1000 AND 6000 AND f.int_CIP REGEXP '^[0-9]{7}$'"
      + ' AND NOT EXISTS (SELECT 1 FROM t_promotion_product pp WHERE pp.lg_FAMILLE_ID = f.lg_FAMILLE_ID)'
      + ' AND (SELECT COUNT(*) FROM t_famille x WHERE x.int_CIP = f.int_CIP) = 1'
      + " AND COALESCE(f.is_scheduled, 0) = 0")).map((x) => ({ x, cip: L.cip(x) }));
    ok('Precondition : ' + NB_PRODUITS + ' produits distincts a CIP unique', new Set(produits.map((y) => y.cip)).size === NB_PRODUITS);

    const ffAvant = pids('firefox.exe');
    vend = await connecter(pw, pw.firefox, { channel: 'moz-firefox', executablePath: G.ENV_E2E.FIREFOX || 'C:/Program Files/Mozilla Firefox/firefox.exe', headless: false, slowMo: 0,
      /* Firefox de l'utilisateur deja ouvert : instance a part, sinon la nouvelle lui passe la main et se ferme */
      args: ['-no-remote'], env: { ...process.env, MOZ_NO_REMOTE: '1' },
      firefoxUserPrefs: { 'ui.prefersReducedMotion': 0, 'widget.windows.window_occlusion_tracking.enabled': false } }, { width: 1366, height: 768 }, SONDE_ESSAI);
    res.pids.vendeuse = pids('firefox.exe').filter((x) => !ffAvant.includes(x));
    const p = vend.p;
    if (AFFINITE) {
      javaAvant = PID_JAVA ? masqueDe(PID_JAVA) : '';
      res.affinite = { masque: AFFINITE, javaAvant, firefox: affinite(res.pids.vendeuse, AFFINITE), java: affinite(PID_JAVA ? [PID_JAVA] : [], AFFINITE) };
      ok('Variante coeurs partages : Firefox et Payara sur ' + AFFINITE, !!PID_JAVA && !/erreur/.test(JSON.stringify(res.affinite)), JSON.stringify(res.affinite));
    }
    ok('Sonde d\'essai posee dans la page de vente', await p.evaluate(() => !!window.__ge));
    await L.nouvelleVente(p);
    res.sondePrestige = await p.evaluate(() => (window.PrestigeSondeGels ? { actif: !!window.PrestigeSondeGels.actif, version: window.PrestigeSondeGels.version || null }
      : window.sondeGels ? { actif: true, version: 'tampermonkey' } : { actif: null, version: null }));
    await lireSonde(p);

    const t0 = Date.now();
    res.phases.temoin = [t0, t0 + TEMOIN_MIN * 60000];
    res.phases.comptable = SANS_COMPTABLE ? null : [t0 + TEMOIN_MIN * 60000, t0 + (TEMOIN_MIN + COMPTABLE_MIN) * 60000];
    const finVente = t0 + (TEMOIN_MIN + (SANS_COMPTABLE ? 0 : COMPTABLE_MIN) + APRES_MIN) * 60000;
    /* le comptable demarre a la fin du temoin, dans son propre navigateur */
    let compTache = Promise.resolve();
    if (!SANS_COMPTABLE) {
      compTache = (async () => {
        await new Promise((x) => setTimeout(x, Math.max(0, res.phases.comptable[0] - Date.now() - 60000))); // connexion une minute avant
        const chrome = () => pids('chrome.exe').concat(pids('chrome-headless-shell.exe'));
        const crAvant = chrome();
        comp = await connecter(pw, pw.chromium, { headless: true, slowMo: 0 }, { width: 1500, height: 900 });
        res.pids.comptable = chrome().filter((x) => !crAvant.includes(x));
        await new Promise((x) => setTimeout(x, Math.max(0, res.phases.comptable[0] - Date.now())));
        res.phases.comptable[0] = Date.now();
        await comptable(comp.p, res.phases.comptable[1], res.comptable);
        res.phases.comptable[1] = Date.now();
      })().catch((e) => { res.erreurs.push('comptable : ' + String(e.message).split('\n')[0]); });
    }
    let v = 0;
    while (Date.now() < finVente) {
      v++;
      try { await vente(p, v, produits, res.ops, res.anomalies); res.ventes++; } catch (e) {
        res.anomalies.push({ v, quoi: 'exception', m: String(e.message).split('\n')[0].slice(0, 300) });
        /* reprise : nouvelle vente (la vente entamee part en attente, retiree au nettoyage) */
        await L.nouvelleVente(p).catch(() => {});
      }
      const s = await lireSonde(p);
      res.gaps.push(...s.gaps); res.images.push(...s.images); res.frappes.push(...s.frappes); res.cacheMs += s.cache;
      ecrire();
      await p.waitForTimeout(PAUSE_CLIENT);
    }
    res.fin = Date.now();
    await compTache;
    const s = await lireSonde(p);
    res.gaps.push(...s.gaps); res.images.push(...s.images); res.frappes.push(...s.frappes);
    res.erreurs.push(...vend.erreurs.map((x) => 'vendeuse : ' + x), ...(comp ? comp.erreurs.map((x) => 'comptable : ' + x) : []));
    const exc = res.anomalies.filter((x) => x.quoi === 'exception').length;
    ok('Ventes encaissees : ' + res.ventes + ' (exceptions ' + exc + ')', res.ventes > 0 && exc <= Math.max(1, res.ventes / 10), JSON.stringify(res.anomalies.slice(0, 3)));
    const cErr = res.comptable.filter((x) => x.erreur);
    if (!SANS_COMPTABLE) { ok('Comptable : ' + res.comptable.length + ' actions (erreurs ' + cErr.length + ')', res.comptable.length > 3 && cErr.length <= res.comptable.length / 4, JSON.stringify(cErr.slice(0, 3))); }
    ok('Page de la vendeuse visible (temps cache) : ' + res.cacheMs + ' ms', res.cacheMs < 5000);
  } catch (e) {
    ok('Deroulement sans exception', false, String(e && e.stack || e).slice(0, 600));
  } finally {
    ecrire();
    if (comp) { await comp.b.close().catch(() => {}); }
    if (vend) { await vend.b.close().catch(() => {}); }
    if (AFFINITE && PID_JAVA && javaAvant) { affinite([PID_JAVA], javaAvant); }
    await A.nettoyer();
    if (paramsAvant) {
      const apres = lireParametres(q, PARAMS_SUIVIS);
      const ecarts = PARAMS_SUIVIS.filter((k) => apres[k] !== paramsAvant[k]).map((k) => k + ' ' + paramsAvant[k] + ' -> ' + apres[k]);
      ok('Bilan avant / apres : parametres rendus a leur valeur d\'avant l\'essai', !ecarts.length, ecarts.join(' ; '));
    }
    A.bilan();
  }
})();
