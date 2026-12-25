/* FERMETURE DES CONNEXIONS INACTIVES DU POOL, APPLIQUEE PAR L'ECRAN « REGLAGES CONSEILLES » (Tenena, caisse11, 19/12).
 *
 * Caisse11 de Tenena, 17 au 19/12 : 16 requetes figees 19 s, chacune sur une connexion du pool morte en silence pendant
 * son repos. Payara remplace lui-meme les connexions libres restees inactives plus de idle-timeout-in-seconds ; le
 * reglage « Fermeture des connexions inactives » le conseille (120 s si la base est sur une autre machine, 300 s si
 * elle est sur la meme) et l'ecran l'applique.
 *
 * Par les clics du super administrateur (Centre de support > Stabilité du serveur > Réglages conseillés), sur un
 * domaine d'essai dont le pool a un delai de 900 s (base sur la meme machine : 300 s conseilles) :
 *  - avant : la ligne est « à ajuster », valeur affichee = domain.xml = asadmin get (900 s), conseil 300 s, explication
 *    avec la duree de repos actuelle (30 min) ; bouton « Appliquer (redémarre) » ; rapprochement : la ligne figure parmi
 *    les reglages que le serveur declare applicables ;
 *  - Lexique : l'entree « Fermeture des connexions inactives » s'affiche au filtre « inactives » ;
 *  - bouton de la ligne : 1er clic = confirmation dans le bouton lui-meme, sans 2e clic il retombe sans rien lancer ;
 *    2e clic : une seule cle envoyee (pool-inactivite), un seul reglage lance par le serveur ;
 *  - le domaine redemarre ; asadmin get et domain.xml : 300 ; la base repond (connexion) ;
 *  - au retour : ligne OK, 300 s, sans bouton, « Vérifié le ... : 1 / 1 réglage(s) pris », journal des evenements
 *    (lancement puis verification, 900 s -> 300 s) ;
 *  - aucune fenetre surgissante, aucune erreur JavaScript ;
 *  - bilan : domain.xml d'origine (empreinte ; ecrit seulement domaine arrete, copie de secours gardee sinon), seuls les
 *    fichiers et lignes de journal de CE lancement retires, resultat precedent rendu ; refus de demarrer si une
 *    application est en attente.
 *
 * Domaine d'essai seulement (PAYARA_DOMAINE) : le test refuse domain1.
 */
const { chromium } = require('playwright-core');
const ENV_E2E = require('../outils/poste');
const { execFileSync } = require('child_process');
const fs = require('fs');
const path = require('path');
const http = require('http');
const crypto = require('crypto');

const res = [];
function ok(n, c, d) { res.push({ n, c: !!c }); console.log((c ? 'PASS' : 'FAIL') + '  ' + n + (d !== undefined ? '  [' + String(d).slice(0, 400) + ']' : '')); }
const URL = (process.env.E2E_URL || (process.env.BASE || 'http://localhost:8080/prestige')).replace(/\/$/, '');
const DOMAINE = ENV_E2E.PAYARA_DOMAINE.replace(/\\/g, '/').replace(/\/$/, '');
const NOM = path.basename(DOMAINE), DOSSIERS = path.dirname(DOMAINE).replace(/\\/g, '/');
const XML = DOMAINE + '/config/domain.xml';
const ASADMIN = process.env.ASADMIN || path.resolve(DOMAINE, '../../../bin/asadmin' + (ENV_E2E.WINDOWS ? '.bat' : ''));
const ENV_ASADMIN = Object.assign({}, process.env); delete ENV_ASADMIN.JAVA_HOME;
const PORT_ADMIN = process.env.E2E_ADMIN_PORT
  || ((fs.readFileSync(XML, 'utf8').match(/<network-listener[^>]*name="admin-listener"[^>]*>/) || [''])[0].match(/port="(\d+)"/) || [0, '4848'])[1];
const q = (s) => execFileSync('mariadb', [...ENV_E2E.MARIADB, '--default-character-set=utf8mb4', ENV_E2E.BASE, '-sNr', '-e', s], { encoding: 'utf8' }).replace(/\r/g, '').trim();
const asadmin = (...a) => execFileSync(ASADMIN, ['--interactive=false', ...a], { encoding: 'latin1', shell: ENV_E2E.WINDOWS, timeout: 300000, env: ENV_ASADMIN, stdio: ['ignore', 'pipe', 'pipe'] });
const empreinte = (b) => crypto.createHash('sha256').update(b).digest('hex');
const attendre = (ms) => new Promise((r) => setTimeout(r, ms));
const POOL = (() => { const x = fs.readFileSync(XML, 'utf8');
  return ((x.match(/<jdbc-resource[^>]*jndi-name="jdbc\/__laborex_pool"[^>]*>/) || [''])[0].match(/pool-name="([^"]+)"/) || [])[1]; })();
const RE_POOL = () => new RegExp('<jdbc-connection-pool\\b[^>]*\\sname="' + POOL + '"[^>]*>');
const CLE = 'pool-inactivite';

/* delai d'inactivite du pool dans domain.xml (attribut de la balise du pool ; absent = null) */
function delaiXml(texte) {
  const m = texte.match(RE_POOL());
  return m ? ((m[0].match(/\sidle-timeout-in-seconds="([^"]*)"/) || [])[1] || null) : null;
}
const delaiAsadmin = () => {
  let s = '';
  try { s = asadmin('--port', PORT_ADMIN, 'get', 'resources.jdbc-connection-pool.' + POOL + '.idle-timeout-in-seconds'); } catch (e) { s = ''; }
  return (s.match(/idle-timeout-in-seconds=(\S*)/) || [])[1] || null;
};
/* domain.xml avec un delai de 900 s sur le pool (attribut remplace ou ajoute) */
const avecDelai = (texte, v) => texte.replace(RE_POOL(), (balise) => (/\sidle-timeout-in-seconds="/.test(balise)
  ? balise.replace(/\sidle-timeout-in-seconds="[^"]*"/, ' idle-timeout-in-seconds="' + v + '"')
  : balise.replace(/<jdbc-connection-pool\b/, '<jdbc-connection-pool idle-timeout-in-seconds="' + v + '"')));

const sonde = () => new Promise((r) => {
  const u = new (require('url').URL)(URL + '/security/index.html');
  const req = http.get({ host: u.hostname, port: u.port, path: u.pathname, timeout: 4000 }, (rep) => { rep.resume(); r(rep.statusCode); });
  req.on('error', () => r(0)); req.on('timeout', () => { req.destroy(); r(0); });
});
async function attendreServeur(maxMs) {
  const t0 = Date.now();
  while (Date.now() - t0 < maxMs) { if (await sonde() === 200) { return true; } await attendre(3000); }
  return false;
}
/* domaine arrete, domain.xml ecrit, domaine relance (sans tube : le serveur ne doit pas garder la sortie) */
const JOURNAL_PROPS = DOMAINE + '/config/logging.properties';
async function relancerAvec(texte, proprietes) {
  /* contre-verification du 17/12 : domain.xml n'est ecrit qu'une fois l'arret constate (page muette) */
  try { asadmin('stop-domain', '--domaindir', DOSSIERS, NOM); } catch (e) { /* deja arrete ? constate ci-dessous */ }
  const t0 = Date.now();
  while (await sonde() !== 0) {
    if (Date.now() - t0 > 120000) { throw new Error('arrêt de ' + NOM + ' non constaté : domain.xml non écrit'); }
    await attendre(3000);
  }
  fs.writeFileSync(XML, texte);
  if (proprietes) { fs.writeFileSync(JOURNAL_PROPS, proprietes); }
  execFileSync(ASADMIN, ['start-domain', '--domaindir', DOSSIERS, NOM], { stdio: 'ignore', shell: ENV_E2E.WINDOWS, env: ENV_ASADMIN, timeout: 300000 });
  return attendreServeur(240000);
}

async function connecter(b) {
  const p = await (await b.newContext({ viewport: { width: 1600, height: 950 } })).newPage();
  p.dialogues = []; p.erreurs = []; p.lectures = [];
  p.on('dialog', (d) => { p.dialogues.push(d.message()); d.dismiss().catch(() => {}); });
  p.on('pageerror', (e) => p.erreurs.push(String(e.message)));
  p.on('response', async (r) => { if (/\/support\/serveur\/reglages(\?|$)/.test(r.url()) && r.request().method() === 'GET') { try { p.lectures.push(await r.json()); } catch (e) { /* ignore */ } } });
  await p.goto(URL + '/security/index.html', { waitUntil: 'domcontentloaded' });
  await p.fill('#str_login', ENV_E2E.LOGIN_SUPPORT); await p.fill('#str_password', 'e2etest'); await p.click('#login');
  await p.waitForURL('**/general/**', { timeout: 120000 });
  await p.waitForFunction(() => window.Ext && window.testextjs && testextjs.app, null, { timeout: 180000 });
  await p.waitForTimeout(2000);
  await p.evaluate(() => testextjs.app.getController('App').onRedirectTo('supportserveur', {}));
  await p.waitForFunction(() => Ext.ComponentQuery.query('supportserveur')[0], null, { timeout: 30000 });
  await p.click('text=Réglages conseillés');
  await p.waitForFunction(() => { const c = Ext.ComponentQuery.query('supportserveur #ongletReglages')[0];
    return c && !c.el.down('.x-mask-msg', true) && Ext.ComponentQuery.query('supportserveur #reglages')[0].getStore().getCount() > 0; }, null, { timeout: 90000 });
  await p.waitForTimeout(1000);
  return p;
}

/* ligne « Fermeture des connexions inactives » telle qu'affichee : etat, valeurs, explication, bouton de la ligne */
const ligne = (p) => p.evaluate((cle) => {
  const g = Ext.ComponentQuery.query('supportserveur #reglages')[0], rec = g.getStore().findRecord('cle', cle, 0, false, true, true);
  if (!rec) { return null; }
  const tr = g.getView().getNode(rec), btn = tr && tr.querySelector('.srv-ligne-btn');
  return { niveau: rec.get('niveau'), actuel: rec.get('actuel'), conseille: rec.get('conseille'), libelle: rec.get('libelle'),
    explication: rec.get('explication'), texteLigne: tr ? tr.textContent : '', bouton: btn ? btn.textContent : null,
    visible: !!(tr && tr.offsetParent) };
}, CLE);

(async () => {
  if (/^domain1$/i.test(NOM)) { console.log('FAIL  domain1 refusé : ce test redémarre le domaine (voir l\'en-tête)'); process.exit(1); }
  if (!POOL) { console.log('FAIL  pool jdbc/__laborex_pool introuvable dans ' + XML); process.exit(1); }
  const b = await ENV_E2E.lancer(chromium);
  const xmlAvant = fs.readFileSync(XML);
  /* le bouton global regle aussi la rotation de server.log (logging.properties) : remise a l'identique */
  const journalAvant = fs.readFileSync(JOURNAL_PROPS);
  const copieTest = path.join(ENV_E2E.TMP, 'domain.xml.e2e-inactivite-' + Date.now());
  fs.writeFileSync(copieTest, xmlAvant);
  const sauvegardesAvant = new Set(fs.readdirSync(DOMAINE + '/config').filter((f) => /^domain\.xml\.avant-prestige-/.test(f)));
  const scripts = path.join(ENV_E2E.STOCKAGE, 'support', 'reglages-payara', NOM);
  const scriptsAvant = new Set(fs.existsSync(scripts) ? fs.readdirSync(scripts) : []);
  const dernierAvant = fs.existsSync(path.join(scripts, 'dernier-resultat.json')) ? fs.readFileSync(path.join(scripts, 'dernier-resultat.json')) : null;
  /* une application en attente serait verifiee (et effacee) par ce test : refus */
  if (fs.existsSync(path.join(scripts, 'en-attente.json'))) {
    await b.close(); fs.unlinkSync(copieTest);
    console.log('FAIL  une application de réglages est en attente sur ' + NOM + ' : test non lancé'); process.exit(1);
  }
  let debut = null, horo = null;
  /* horodatage du lancement du test (appliquer-<horo>.bat) : seuls ses fichiers et ses lignes de journal sont retires */
  const lancementDuTest = () => { const l = fs.existsSync(scripts) ? fs.readdirSync(scripts).filter((f) => /^appliquer-\d{8}-\d{6}\.bat$/.test(f) && !scriptsAvant.has(f)) : [];
    return l.length === 1 ? l[0].slice('appliquer-'.length, -4) : null; };
  const lanceLe = (h) => h.slice(0, 4) + '-' + h.slice(4, 6) + '-' + h.slice(6, 8) + ' ' + h.slice(9, 11) + ':' + h.slice(11, 13) + ':' + h.slice(13, 15);
  const filtreJournal = (h) => "str_TABLE_CONCERN = 'payara' AND str_CREATED_BY = '" + ENV_E2E.LOGIN_SUPPORT + "' AND dt_CREATED >= '" + debut
    + "' AND (str_DETAIL LIKE '%appliquer-" + h + ".bat%' OR str_DETAIL LIKE 'Lancé le " + lanceLe(h) + " par %')";
  try {
    /* pool dont le delai est de 900 s (base sur la meme machine : 300 s conseilles) */
    const pret = await relancerAvec(avecDelai(xmlAvant.toString('utf8'), '900'));
    debut = q('SELECT NOW()');
    ok('Préparation : domaine relancé, délai du pool 900 s (domain.xml et asadmin)', pret
      && delaiXml(fs.readFileSync(XML, 'utf8')) === '900' && delaiAsadmin() === '900', delaiXml(fs.readFileSync(XML, 'utf8')) + ' / ' + delaiAsadmin());

    let p = await connecter(b);
    const lecture = p.lectures[p.lectures.length - 1] || {};
    ok('L\'écran est bien celui du domaine préparé', lecture.payara && lecture.payara.domaine === NOM, lecture.payara && lecture.payara.domaine);
    if (!(lecture.payara && lecture.payara.domaine === NOM)) { throw new Error('écran d\'un autre domaine : rien n\'est appliqué'); }
    const avant = await ligne(p);
    ok('Avant : ligne « Fermeture des connexions inactives » affichée, à ajuster', avant && avant.visible && avant.niveau === 'A_AJUSTER'
      && avant.libelle === 'Fermeture des connexions inactives', JSON.stringify(avant));
    ok('Rapprochement avant : affiché = domain.xml = asadmin get (900 s), conseil 300 s (base sur cette machine)', avant
      && avant.actuel === delaiXml(fs.readFileSync(XML, 'utf8')) + ' s' && avant.actuel === delaiAsadmin() + ' s' && avant.conseille === '300 s'
      && avant.texteLigne.includes('900 s') && avant.texteLigne.includes('300 s'), JSON.stringify(avant));
    ok('Avant : explication avec la durée de repos actuelle (jusqu\'à 30 min)', avant && /jusqu'à 30 min de repos/.test(avant.explication), avant && avant.explication);
    ok('Avant : bouton « Appliquer (redémarre) » sur la ligne', avant && avant.bouton === 'Appliquer (redémarre)', avant && avant.bouton);
    const serveur = (lecture.data || []).find((x) => x.cle === CLE) || {};
    ok('Rapprochement : écran = réponse du serveur (valeurs, niveau, applicable)', serveur.applicable === true && serveur.actuel === avant.actuel
      && serveur.conseille === avant.conseille && serveur.niveau === avant.niveau, JSON.stringify(serveur).slice(0, 300));

    /* Lexique : l'entree s'affiche au filtre « inactives » */
    await p.click('text=Lexique');
    await p.fill('[id="' + await p.evaluate(() => Ext.ComponentQuery.query('supportserveur #filtreLexique')[0].inputEl.id) + '"]', 'inactives');
    await p.waitForTimeout(1200);
    const lexique = await p.evaluate(() => Ext.ComponentQuery.query('supportserveur #ongletLexique')[0].body.dom.textContent);
    ok('Lexique : « Fermeture des connexions inactives » au filtre « inactives », avec 120 et 300 secondes', /Fermeture des connexions inactives/.test(lexique)
      && /120 secondes/.test(lexique) && /300 secondes/.test(lexique), lexique.slice(0, 300));
    await p.click('text=Réglages conseillés');
    await p.waitForTimeout(800);

    /* bouton de la ligne : armement dans le bouton lui-meme, puis il retombe sans rien lancer (6 s) */
    const cliquerLigne = async () => {
      const id = await p.evaluate((cle) => { const g = Ext.ComponentQuery.query('supportserveur #reglages')[0],
        rec = g.getStore().findRecord('cle', cle, 0, false, true, true); return g.getView().getNode(rec).id; }, CLE);
      await p.click('[id="' + id + '"] .srv-ligne-btn');
    };
    await cliquerLigne();
    const arme = await ligne(p);
    ok('Bouton de la ligne : 1er clic = confirmation dans le bouton lui-même', arme.bouton === 'Confirmer : Payara redémarre', arme.bouton);
    await p.waitForTimeout(7000);
    ok('Bouton de la ligne : sans 2e clic, il retombe et rien n\'est lancé', (await ligne(p)).bouton === 'Appliquer (redémarre)' && !lancementDuTest(), (await ligne(p)).bouton);

    /* deux clics : une seule cle envoyee, un seul reglage lance */
    const envoi = p.waitForRequest((r) => /\/support\/serveur\/reglages\/payara$/.test(r.url()) && r.method() === 'POST', { timeout: 60000 });
    const reponse = p.waitForResponse((r) => /\/support\/serveur\/reglages\/payara$/.test(r.url()) && r.request().method() === 'POST', { timeout: 180000 });
    await cliquerLigne(); await p.waitForTimeout(400); await cliquerLigne();
    const cles = JSON.parse((await envoi).postData() || '{}').cles || [];
    const rep = await (await reponse).json().catch(() => ({}));
    const lance = await p.evaluate(() => Ext.ComponentQuery.query('supportserveur #etatReglages')[0].getEl().dom.textContent);
    ok('Rapprochement : une seule clé envoyée (pool-inactivite) = un réglage lancé par le serveur', JSON.stringify(cles) === JSON.stringify([CLE])
      && rep.lance === true && rep.reglages === 1, JSON.stringify(cles) + ' | ' + JSON.stringify(rep).slice(0, 200));
    ok('Message : « Payara applique 1 réglage(s) puis redémarre »', /Payara applique 1 réglage\(s\) puis redémarre/.test(lance), lance);
    if (rep.lance !== true) { throw new Error('lancement refusé par le serveur : ' + (rep.message || JSON.stringify(rep))); }
    horo = lancementDuTest();
    ok('Aucune fenêtre surgissante, aucune erreur JavaScript', p.dialogues.length === 0 && p.erreurs.length === 0, p.dialogues.concat(p.erreurs).join(' | '));

    /* le serveur cesse de repondre puis revient */
    let tombe = false; const t0 = Date.now();
    while (Date.now() - t0 < 300000) {
      const s = await sonde();
      if (!s) { tombe = true; } else if (tombe && s === 200) { break; }
      await attendre(3000);
    }
    ok('Le domaine a redémarré', tombe && await sonde() === 200, Math.round((Date.now() - t0) / 1000) + ' s');
    const apresXml = delaiXml(fs.readFileSync(XML, 'utf8')), apresAsadmin = delaiAsadmin();
    /* 300 est la valeur par defaut : Payara retire alors l'attribut de domain.xml (essai du 19/12), lu 300 par Prestige */
    ok('Rapprochement domain.xml / asadmin : 300 (attribut retiré = défaut de Payara)', (apresXml === '300' || apresXml === null) && apresAsadmin === '300', apresXml + ' | ' + apresAsadmin);
    const journal = horo ? ['appliquer-' + horo + '.log'].filter((f) => fs.existsSync(path.join(scripts, f))) : [];
    const contenu = journal.length ? fs.readFileSync(path.join(scripts, journal[0]), 'latin1') : '';
    const bat = horo && fs.existsSync(path.join(scripts, 'appliquer-' + horo + '.bat')) ? fs.readFileSync(path.join(scripts, 'appliquer-' + horo + '.bat'), 'latin1') : '';
    ok('Script : une seule commande set, idle-timeout-in-seconds=300, journal « FIN 0 »', journal.length === 1 && /FIN 0/.test(contenu)
      && (bat.match(/ set /g) || []).length === 1 && bat.includes('.idle-timeout-in-seconds=300'), contenu.slice(-300));

    await p.close();
    p = await connecter(b); /* la connexion lit la base : le pool regle fonctionne */
    const apres = await ligne(p);
    ok('Au retour : ligne OK, 300 s = domain.xml, sans bouton', apres && apres.niveau === 'OK' && apres.actuel === '300 s' && apres.bouton === null, JSON.stringify(apres));
    const verif = await p.evaluate(() => Ext.ComponentQuery.query('supportserveur #etatPayara')[0].getEl().dom.textContent);
    ok('Au retour : « Vérifié le ... : 1 / 1 réglage(s) pris »', /Vérifié le .* : 1 \/ 1 réglage\(s\) pris/.test(verif), verif);
    const lignes = q("SELECT REPLACE(str_DETAIL, '\\n', ' ; ') FROM t_event_log WHERE " + filtreJournal(horo) + " ORDER BY dt_CREATED").split('\n').filter(Boolean);
    ok('Journal des événements : lancement puis vérification de pool-inactivite (900 s -> 300 s)', lignes.length === 2
      && lignes.every((l) => /pool-inactivite : 900 s -> 300 s/.test(l)), lignes.join(' || '));
    ok('Au retour : aucune fenêtre, aucune erreur JavaScript', p.dialogues.length === 0 && p.erreurs.length === 0, p.dialogues.concat(p.erreurs).join(' | '));
  } catch (e) {
    ok('Déroulement sans exception', false, e.stack);
  } finally {
    try { await b.close(); } catch (e) { /* navigateur deja ferme : la remise en etat continue */ }
    horo = horo || lancementDuTest();
    /* script detache du test encore en cours : attendre sa fin (« FIN ») avant de remettre domain.xml */
    if (horo) {
      const lg = path.join(scripts, 'appliquer-' + horo + '.log'); const t0 = Date.now();
      while (Date.now() - t0 < 300000 && !(fs.existsSync(lg) && /FIN /.test(fs.readFileSync(lg, 'latin1')))) { await attendre(3000); }
    }
    let remis = false;
    try { remis = await relancerAvec(fs.readFileSync(copieTest), journalAvant); } catch (e) { ok('Remise en état du domaine', false, e.message); }
    const identique = empreinte(fs.readFileSync(XML)) === empreinte(xmlAvant) && empreinte(fs.readFileSync(JOURNAL_PROPS)) === empreinte(journalAvant);
    /* la copie de secours n'est retiree qu'une fois domain.xml remis a l'identique et le domaine reparti */
    if (remis && identique) { fs.unlinkSync(copieTest); } else { console.log('      copie de secours de domain.xml gardée : ' + copieTest); }
    if (horo) {
      const sauvegarde = DOMAINE + '/config/domain.xml.avant-prestige-' + horo;
      if (fs.existsSync(sauvegarde) && !sauvegardesAvant.has(path.basename(sauvegarde))) { fs.unlinkSync(sauvegarde); }
      for (const f of ['appliquer-' + horo + '.bat', 'appliquer-' + horo + '.log']) { if (fs.existsSync(path.join(scripts, f))) { fs.unlinkSync(path.join(scripts, f)); } }
    }
    for (const f of ['en-attente.json']) { if (!scriptsAvant.has(f) && fs.existsSync(path.join(scripts, f))) { fs.unlinkSync(path.join(scripts, f)); } }
    const resultat = path.join(scripts, 'dernier-resultat.json');
    if (dernierAvant) { fs.writeFileSync(resultat, dernierAvant); } else if (fs.existsSync(resultat)) { fs.unlinkSync(resultat); }
    if (debut && horo) { q('DELETE FROM t_event_log WHERE ' + filtreJournal(horo)); }
    const restants = debut && horo ? q('SELECT COUNT(*) FROM t_event_log WHERE ' + filtreJournal(horo)) : '0';
    const etrangers = fs.existsSync(scripts) ? fs.readdirSync(scripts).filter((f) => !scriptsAvant.has(f)) : [];
    ok('Bilan : domain.xml et logging.properties d\'origine, sauvegarde, scripts, résultat et journal du test retirés', remis && identique && restants === '0'
      && (!dernierAvant || empreinte(fs.readFileSync(resultat)) === empreinte(dernierAvant)) && etrangers.length === 0,
      NOM + ' journal restant ' + restants + (etrangers.length ? ' ; autres fichiers nouveaux (laissés) : ' + etrangers.join(',') : ''));
    const n = res.filter((x) => x.c).length;
    console.log(`\n${n}/${res.length} PASS`);
    process.exit(n === res.length ? 0 : 1);
  }
})();
