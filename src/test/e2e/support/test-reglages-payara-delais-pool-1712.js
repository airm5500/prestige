/* DELAIS DU POOL APPLIQUES PAR L'ECRAN « REGLAGES CONSEILLES » (constat Tenena du 17/12).
 *
 * Caisse 2 de Tenena : « Appliquer et redémarrer Payara » lance, 0 erreur, mais la ligne « Délais et maintien des
 * connexions » (connectTimeout, socketTimeout, tcpKeepAlive) etait comptee par l'ecran puis ecartee en silence par le
 * serveur (proprietes hors de la liste fermee) ; a 12 h 27, une connexion morte a fige la caisse 19 s.
 *
 * Par les clics du super administrateur (Centre de support > Stabilité du serveur > Réglages conseillés), sur un
 * domaine d'essai dont le pool n'a aucun des trois delais :
 *  - avant : la ligne est « à ajuster », ses valeurs = domain.xml ; bouton « Appliquer (redémarre) » sur la ligne ;
 *    rapprochement : le nombre annonce par « Appliquer et redémarrer Payara » = lignes Payara a bouton = reglages que le
 *    serveur declare applicables (reponse de GET reglages) ;
 *  - bouton de la ligne : 1er clic = confirmation dans le bouton lui-meme, sans 2e clic il retombe sans rien lancer ;
 *  - « Appliquer et redémarrer Payara » (chemin de Tenena) : cles envoyees = lignes a bouton (memoire decochee),
 *    comprennent pool-delais ; nombre annonce = cles envoyees = reglages lances par le serveur ;
 *  - le domaine redemarre ; asadmin get et domain.xml : 5000, 600000, true ; la base repond (connexion) ;
 *  - au retour : ligne OK avec les memes valeurs, « Vérifié le ... : N / N réglage(s) pris », journal des evenements
 *    (lancement puis verification, avant -> apres) ;
 *  - aucune fenetre surgissante, aucune erreur JavaScript ;
 *  - bilan : domain.xml d'origine (empreinte ; ecrit seulement domaine arrete, copie de secours gardee sinon), seuls les
 *    fichiers et lignes de journal de CE lancement retires (horodatage appliquer-<horo>), resultat precedent rendu ;
 *    refus de demarrer si une application est en attente.
 *
 * Domaine d'essai seulement (PAYARA_DOMAINE) : le test refuse domain1. Proprietes du pool changees domaine arrete
 * (une propriete changee a chaud fait recreer le pool sans son mot de passe, essai du 19/11).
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
const DELAIS = ['connectTimeout', 'socketTimeout', 'tcpKeepAlive'];
const POOL = (() => { const x = fs.readFileSync(XML, 'utf8');
  return ((x.match(/<jdbc-resource[^>]*jndi-name="jdbc\/__laborex_pool"[^>]*>/) || [''])[0].match(/pool-name="([^"]+)"/) || [])[1]; })();

/* valeurs des trois proprietes dans domain.xml (corps du pool seulement ; aucune autre propriete lue) */
function delaisXml(texte) {
  const debut = texte.search(new RegExp('<jdbc-connection-pool[^>]*\\sname="' + POOL + '"'));
  const corps = debut < 0 ? '' : texte.slice(debut, texte.indexOf('</jdbc-connection-pool>', debut));
  const o = {};
  for (const k of DELAIS) {
    const m = corps.match(new RegExp('<property\\b[^>]*\\sname="' + k + '"[^>]*>', 'i'));
    o[k] = m ? (m[0].match(/\svalue="([^"]*)"/) || [])[1] : null;
  }
  return o;
}
const delaisAsadmin = () => {
  const o = {};
  for (const k of DELAIS) {
    let s = '';
    try { s = asadmin('--port', PORT_ADMIN, 'get', 'resources.jdbc-connection-pool.' + POOL + '.property.' + k); } catch (e) { s = ''; }
    o[k] = (s.match(new RegExp('property\\.' + k + '=(\\S*)')) || [])[1] || null;
  }
  return o;
};
const sansDelais = (texte) => {
  const debut = texte.search(new RegExp('<jdbc-connection-pool[^>]*\\sname="' + POOL + '"'));
  const fin = texte.indexOf('</jdbc-connection-pool>', debut);
  let corps = texte.slice(debut, fin);
  for (const k of DELAIS) { corps = corps.replace(new RegExp('<property\\b[^>]*\\sname="' + k + '"[^>]*>(\\s*</property>)?', 'gi'), ''); }
  return texte.slice(0, debut) + corps + texte.slice(fin);
};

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

/* ligne « Délais et maintien des connexions » telle qu'affichee : etat, valeurs, bouton de la ligne */
const ligneDelais = (p) => p.evaluate(() => {
  const g = Ext.ComponentQuery.query('supportserveur #reglages')[0], rec = g.getStore().findRecord('cle', 'pool-delais', 0, false, true, true);
  if (!rec) { return null; }
  const tr = g.getView().getNode(rec), btn = tr && tr.querySelector('.srv-ligne-btn');
  return { niveau: rec.get('niveau'), actuel: rec.get('actuel'), texteLigne: tr ? tr.textContent : '', bouton: btn ? btn.textContent : null };
});

(async () => {
  if (/^domain1$/i.test(NOM)) { console.log('FAIL  domain1 refusé : ce test redémarre le domaine (voir l\'en-tête)'); process.exit(1); }
  if (!POOL) { console.log('FAIL  pool jdbc/__laborex_pool introuvable dans ' + XML); process.exit(1); }
  const b = await ENV_E2E.lancer(chromium);
  const xmlAvant = fs.readFileSync(XML);
  /* le bouton global regle aussi la rotation de server.log (logging.properties) : remise a l'identique */
  const journalAvant = fs.readFileSync(JOURNAL_PROPS);
  const copieTest = path.join(ENV_E2E.TMP, 'domain.xml.e2e-delais-' + Date.now());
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
    /* pool sans aucun des trois delais, comme la caisse 2 de Tenena */
    const pret = await relancerAvec(sansDelais(xmlAvant.toString('utf8')));
    debut = q('SELECT NOW()');
    const xmlPrepare = fs.readFileSync(XML);
    ok('Préparation : domaine relancé, pool sans délais (domain.xml et asadmin)', pret
      && Object.values(delaisXml(xmlPrepare.toString('utf8'))).every((v) => v === null)
      && Object.values(delaisAsadmin()).every((v) => v === null), JSON.stringify(delaisAsadmin()));

    let p = await connecter(b);
    const avant = await ligneDelais(p);
    ok('Avant : « Délais et maintien des connexions » à ajuster, valeurs = domain.xml (absentes)', avant && avant.niveau === 'A_AJUSTER'
      && /connexion absent, lecture absent, tcpKeepAlive non/.test(avant.actuel), JSON.stringify(avant));
    ok('Avant : bouton « Appliquer (redémarre) » sur la ligne', avant && avant.bouton === 'Appliquer (redémarre)', avant && avant.bouton);

    /* rapprochement : nombre annonce = lignes Payara a bouton = reglages applicables selon le serveur */
    const lecture = p.lectures[p.lectures.length - 1] || {};
    ok('L\'écran est bien celui du domaine préparé', lecture.payara && lecture.payara.domaine === NOM, lecture.payara && lecture.payara.domaine);
    if (!(lecture.payara && lecture.payara.domaine === NOM)) { throw new Error('écran d\'un autre domaine : rien n\'est appliqué'); }
    const applicablesServeur = (lecture.data || []).filter((x) => x.domaine === 'PAYARA' && x.niveau !== 'OK' && x.applicable === true).map((x) => x.cle).sort();
    const aBouton = await p.evaluate(() => { const g = Ext.ComponentQuery.query('supportserveur #reglages')[0], l = [];
      g.getStore().each((rec) => { const tr = g.getView().getNode(rec); if (rec.get('domaine') === 'PAYARA' && tr && tr.querySelector('.srv-ligne-btn')) { l.push(rec.get('cle')); } });
      return l.sort(); });
    const global = await p.evaluate(() => { const x = Ext.ComponentQuery.query('supportserveur #appliquerPayara')[0],
      c = Ext.ComponentQuery.query('supportserveur #avecMemoireJava')[0];
      return { id: x.getEl().id, visible: x.isVisible(), memoire: c.isVisible() && c.getValue() }; });
    await p.click('#' + global.id);
    const annonce = await p.evaluate(() => Ext.ComponentQuery.query('supportserveur #appliquerPayara')[0].getText());
    const n = +((annonce.match(/^Confirmer : (\d+) réglage\(s\)/) || [])[1]);
    const attendus = aBouton.filter((k) => global.memoire || k !== 'Xms');
    ok('Rapprochement : nombre annoncé = lignes à bouton = réglages applicables du serveur', applicablesServeur.length > 0
      && JSON.stringify(applicablesServeur) === JSON.stringify(aBouton) && n === attendus.length,
      annonce + ' | lignes ' + aBouton.join(',') + ' | serveur ' + applicablesServeur.join(','));
    ok('Rapprochement : la ligne des délais figure parmi les réglages applicables', applicablesServeur.includes('pool-delais'), applicablesServeur.join(','));
    /* bouton global laisse retomber sans confirmer (6 s) */
    await p.waitForFunction(() => !/^Confirmer/.test(Ext.ComponentQuery.query('supportserveur #appliquerPayara')[0].getText()), null, { timeout: 15000 }).catch(() => {});

    /* bouton de la ligne : armement dans le bouton lui-meme, puis il retombe sans rien lancer (6 s) */
    const cliquerLigne = async () => {
      const id = await p.evaluate(() => { const g = Ext.ComponentQuery.query('supportserveur #reglages')[0],
        rec = g.getStore().findRecord('cle', 'pool-delais', 0, false, true, true); return g.getView().getNode(rec).id; });
      await p.click('[id="' + id + '"] .srv-ligne-btn');
    };
    await cliquerLigne();
    const arme = await ligneDelais(p);
    ok('Bouton de la ligne : 1er clic = confirmation dans le bouton lui-même', arme.bouton === 'Confirmer : Payara redémarre', arme.bouton);
    await p.waitForTimeout(7000);
    ok('Bouton de la ligne : sans 2e clic, il retombe et rien n\'est lancé', (await ligneDelais(p)).bouton === 'Appliquer (redémarre)' && !lancementDuTest(), (await ligneDelais(p)).bouton);

    /* chemin de Tenena : « Appliquer et redémarrer Payara », memoire Java decochee (machine d'essai) */
    const caseMemoire = await p.evaluate(() => { const c = Ext.ComponentQuery.query('supportserveur #avecMemoireJava')[0]; return { visible: c.isVisible(), coche: c.getValue(), id: c.inputEl && c.inputEl.id }; });
    if (caseMemoire.visible && caseMemoire.coche) { await p.click('#' + caseMemoire.id); }
    const envoi = p.waitForRequest((r) => /\/support\/serveur\/reglages\/payara$/.test(r.url()) && r.method() === 'POST', { timeout: 60000 });
    const reponse = p.waitForResponse((r) => /\/support\/serveur\/reglages\/payara$/.test(r.url()) && r.request().method() === 'POST', { timeout: 180000 });
    await p.click('#' + global.id);
    const annonce2 = await p.evaluate(() => Ext.ComponentQuery.query('supportserveur #appliquerPayara')[0].getText());
    const n2 = +((annonce2.match(/^Confirmer : (\d+) réglage\(s\)/) || [])[1]);
    await p.waitForTimeout(400); await p.click('#' + global.id);
    const cles = (JSON.parse((await envoi).postData() || '{}').cles || []).slice().sort();
    const rep = await (await reponse).json().catch(() => ({}));
    const lance = await p.evaluate(() => Ext.ComponentQuery.query('supportserveur #etatReglages')[0].getEl().dom.textContent);
    ok('Rapprochement : clés envoyées = lignes à bouton (sans la mémoire Java) et comprennent pool-delais', JSON.stringify(cles) === JSON.stringify(aBouton.filter((k) => k !== 'Xms'))
      && cles.includes('pool-delais'), cles.join(','));
    ok('Rapprochement : nombre annoncé = clés envoyées = réglages lancés par le serveur', n2 === cles.length && rep.lance === true && rep.reglages === cles.length,
      annonce2 + ' | envoyées ' + cles.length + ' | serveur ' + JSON.stringify(rep).slice(0, 200));
    ok('Message : « Payara applique N réglage(s) puis redémarre », N = clés envoyées', new RegExp('Payara applique ' + cles.length + ' réglage\\(s\\) puis redémarre').test(lance), lance);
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
    const apresXml = delaisXml(fs.readFileSync(XML, 'utf8')), apresAsadmin = delaisAsadmin();
    const voulu = { connectTimeout: '5000', socketTimeout: '600000', tcpKeepAlive: 'true' };
    ok('Rapprochement domain.xml / asadmin : 5000, 600000, true', JSON.stringify(apresXml) === JSON.stringify(voulu)
      && JSON.stringify(apresAsadmin) === JSON.stringify(voulu), JSON.stringify(apresXml) + ' | ' + JSON.stringify(apresAsadmin));
    const journal = horo ? ['appliquer-' + horo + '.log'].filter((f) => fs.existsSync(path.join(scripts, f))) : [];
    const contenu = journal.length ? fs.readFileSync(path.join(scripts, journal[0]), 'latin1') : '';
    ok('Journal du script : les 3 propriétés posées, « FIN 0 »', journal.length === 1 && /FIN 0/.test(contenu)
      && DELAIS.every((k) => contenu.includes('property.' + k + '=')), contenu.slice(-300));

    await p.close();
    p = await connecter(b); /* la connexion lit la base : le pool regle fonctionne */
    const apres = await ligneDelais(p);
    ok('Au retour : ligne OK, valeurs = domain.xml', apres && apres.niveau === 'OK'
      && /connexion 5000 ms, lecture 600000 ms, tcpKeepAlive oui/.test(apres.actuel) && apres.bouton === null, JSON.stringify(apres));
    const verif = await p.evaluate(() => Ext.ComponentQuery.query('supportserveur #etatPayara')[0].getEl().dom.textContent);
    const pris = verif.match(/Vérifié le .* : (\d+) \/ (\d+) réglage\(s\) pris/);
    ok('Au retour : « Vérifié le ... : N / N réglage(s) pris », N = clés envoyées', pris && +pris[1] === +pris[2] && +pris[2] === cles.length, verif);
    const lignes = q("SELECT REPLACE(str_DETAIL, '\\n', ' ; ') FROM t_event_log WHERE " + filtreJournal(horo) + " ORDER BY dt_CREATED").split('\n').filter(Boolean);
    ok('Journal des événements : lancement puis vérification de pool-delais (avant -> après)', lignes.length === 2
      && /pool-delais : connexion absent, lecture absent, tcpKeepAlive non -> connexion 5000 ms, lecture 600000 ms, tcpKeepAlive oui/.test(lignes[0])
      && /pool-delais : connexion absent, lecture absent, tcpKeepAlive non -> connexion 5000 ms, lecture 600000 ms, tcpKeepAlive oui/.test(lignes[1]), lignes.join(' || '));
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
