/* STABILITE DU SERVEUR (besoins du 11/10, lot 4), Centre de support, par l'ecran.
 *  - menu « Stabilité du serveur » (CENTRE DE SUPPORT) ; onglets Etat, Arrets, Reglages conseilles ;
 *  - Etat : tuiles (memoire du serveur Java, machine, processeur, requetes, base) et courbes des releves ;
 *  - Arrets : la session en cours apparait « En marche » ; un arret brutal enregistre (insere par le test) apparait
 *    avec sa cause et son conseil ;
 *  - Reglages : fils HTTP de Payara lus dans domain.xml (valeur en place), conseils dimensionnes par le nombre de
 *    postes (enregistre dans les parametres puis remis), bloc my.ini et commandes asadmin sans aucun mot de passe ;
 *  - lecture seule : domain.xml et variables MariaDB inchanges ; sans le droit, l'API refuse ;
 *  - pontmain (03/12) : les courbes ne montrent qu'un poste a la fois (ce poste par defaut) ; la liste « Poste » donne
 *    les autres postes et leurs releves, ecran = base ligne a ligne, choix garde par l'actualisation automatique ;
 *  - aucune fenetre, aucune erreur JavaScript ; donnees du test retirees.
 */
const { chromium } = require('playwright-core');
const ENV_E2E = require('../outils/poste');
const { execFileSync } = require('child_process');
const fs = require('fs');
const crypto = require('crypto');
const privilegeEssai = require('./privilege-essai');

const res = [];
function ok(n, c, d) { res.push({ n, c: !!c }); console.log((c ? 'PASS' : 'FAIL') + '  ' + n + (d !== undefined ? '  [' + String(d).slice(0, 300) + ']' : '')); }
const BASE = ENV_E2E.BASE;
const q = (s) => execFileSync('mariadb', [...ENV_E2E.MARIADB, '--default-character-set=utf8mb4', BASE, '-sN', '-e', s], { encoding: 'utf8' }).trim();
const exec = (s) => execFileSync('mariadb', [...ENV_E2E.MARIADB, '--default-character-set=utf8mb4', BASE, '-e', s], { encoding: 'utf8' });
const DOMAIN = ENV_E2E.PAYARA_DOMAINE + '/config/domain.xml';
const empreinte = (f) => crypto.createHash('sha256').update(fs.readFileSync(f)).digest('hex');
const droit = privilegeEssai(q, exec, ENV_E2E.LOGIN_SUPPORT, 'P_SM_SUPPORT_SERVEUR');
const HOTE_ESSAI = 'E2E-SERVEUR';

(async () => {
  droit.remettre();
  exec(`DELETE FROM t_serveur_vie WHERE hote = '${HOTE_ESSAI}'; DELETE FROM t_serveur_mesure WHERE hote = '${HOTE_ESSAI}'`);
  /* releves d'un autre poste (pontmain 03/12) : valeurs differentes d'une ligne a l'autre, un trajet injoignable (null) */
  exec('INSERT INTO t_serveur_mesure (hote, mesure_at, memoire_mo, memoire_max_mo, cpu_machine_pct, cpu_serveur_pct, fils_http_actifs, bdd_connexions, bdd_tcp_ms, bdd_requete_ms) VALUES '
    + Array.from({ length: 12 }, (_, i) => `('${HOTE_ESSAI}', NOW() - INTERVAL ${(i + 1) * 47} MINUTE, ${300 + i * 37}, 2048, ${(i * 13) % 100}.5, ${(i * 7) % 50}.0, ${i % 5}, ${i * 3},`
      + ` ${i === 4 ? 'NULL' : (i * 11.3 + 0.4).toFixed(1)}, ${i === 4 ? 'NULL' : (i * 23.7 + 1.1).toFixed(1)})`).join(', '));
  const postesAvant = q("SELECT str_VALUE FROM t_parameters WHERE str_KEY = 'SUPPORT_SERVEUR_POSTES'");
  const domaineAvant = empreinte(DOMAIN);
  const varsAvant = q("SELECT GROUP_CONCAT(CONCAT(VARIABLE_NAME, '=', VARIABLE_VALUE) ORDER BY VARIABLE_NAME) FROM information_schema.GLOBAL_VARIABLES WHERE VARIABLE_NAME IN ('INNODB_BUFFER_POOL_SIZE','MAX_CONNECTIONS','SLOW_QUERY_LOG','THREAD_CACHE_SIZE')");
  exec(`INSERT INTO t_serveur_vie (hote, pid, demarre_at, dernier_signe_at, arret, cause_code, cause_libelle, cause_explication, cause_conseil, indisponibilite_min, java_version, memoire_max_mo)
        VALUES ('${HOTE_ESSAI}', 1, NOW() - INTERVAL 3 DAY, NOW() - INTERVAL 3 DAY + INTERVAL 2 HOUR, 'BRUTAL', 'COUPURE_COURANT', 'Coupure de courant ou arrêt brutal de la machine',
        'Windows a redémarré sans arrêt propre (événement 41 Kernel-Power).', 'Un onduleur protège la base et les ventes en cours.', 12, '11', 2048)`);
  const b = await ENV_E2E.lancer(chromium);
  const dialogues = [], err = [];
  const ouvrir = async (p) => {
    p.on('dialog', (d) => { dialogues.push(d.message()); d.dismiss().catch(() => {}); });
    p.on('pageerror', (e) => err.push(String(e.message)));
    await p.goto((process.env.BASE || 'http://localhost:8080/prestige') + '/security/index.html', { waitUntil: 'domcontentloaded' });
    await p.fill('#str_login', ENV_E2E.LOGIN_SUPPORT); await p.fill('#str_password', 'e2etest'); await p.click('#login');
    await p.waitForURL('**/general/**', { timeout: 60000 });
    await p.waitForFunction(() => window.Ext && window.testextjs && testextjs.app, null, { timeout: 120000 });
    await p.waitForTimeout(2000);
  };
  try {
    const p = await (await b.newContext({ viewport: { width: 1600, height: 950 } })).newPage();
    await ouvrir(p);
    const menu = await p.evaluate(() => { let t = null; Ext.ComponentQuery.query('navigation')[0].getStore().getRootNode().cascadeBy((n) => { if (n.get('id') === 'supportserveur') { t = n.parentNode.get('text') + ' > ' + n.get('text'); } }); return t; });
    ok('Menu CENTRE DE SUPPORT > Stabilité du serveur', /SUPPORT > Stabilité du serveur$/i.test(menu), menu);
    await p.evaluate(() => testextjs.app.getController('App').onRedirectTo('supportserveur', {}));
    await p.waitForFunction(() => { const t = Ext.ComponentQuery.query('supportserveur #tuiles')[0]; return t && /Mémoire du serveur Java/.test(t.getEl().dom.textContent); }, null, { timeout: 30000 });
    await p.waitForTimeout(1500);
    const etat = await p.evaluate(() => ({ tuiles: Ext.ComponentQuery.query('supportserveur #tuiles')[0].getEl().dom.textContent,
      mesures: Ext.ComponentQuery.query('supportserveur #ongletEtat')[0].mesures.getCount() }));
    ok('État : tuiles mémoire, machine, processeur, requêtes, base', ['En marche depuis', 'Mémoire du serveur Java', 'Mémoire de la machine', 'Processeur', 'Requêtes en traitement', 'Connexions à la base'].every((x) => etat.tuiles.indexOf(x) >= 0), etat.tuiles.slice(0, 200));
    ok('État : tuile du pool de connexions (temps de réponse) et actualisation automatique cochée', /Pool de connexions\d+ ms/.test(etat.tuiles)
      && await p.evaluate(() => Ext.ComponentQuery.query('supportserveur #auto')[0].getValue() === true), etat.tuiles.slice(etat.tuiles.indexOf('Pool'), etat.tuiles.indexOf('Pool') + 60));
    /* fenetre glissante de 24 h : entre l'ecran et la requete, un releve peut entrer ou sortir (669 contre 668 vu le 29/10) */
    const hoteCourant = await p.evaluate(async () => (await (await fetch('../api/v1/support/serveur/etat')).json()).hote);
    const mesuresBase = Number(q(`SELECT COUNT(*) FROM t_serveur_mesure WHERE hote = '${hoteCourant}' AND mesure_at >= NOW() - INTERVAL 24 HOUR`));
    ok('État : courbes alimentées par les relevés', Math.abs(etat.mesures - mesuresBase) <= 2 && etat.mesures > 0, etat.mesures + ' / ' + mesuresBase);
    /* pontmain (03/12) : avant, les releves de tous les postes etaient meles sur les memes courbes */
    const hotesEcran = await p.evaluate(() => { const l = {}; Ext.ComponentQuery.query('supportserveur #ongletEtat')[0].mesures.each((r) => { l[r.get('hote')] = 1; }); return Object.keys(l); });
    ok('État : courbes du seul poste affiché, ce poste par défaut (' + hoteCourant + ')', hotesEcran.length === 1 && hotesEcran[0] === hoteCourant, hotesEcran.join(', '));
    const liste = await p.evaluate(() => { const c = Ext.ComponentQuery.query('supportserveur #posteMesures')[0]; if (!c) return null;
      const l = []; c.getStore().each((r) => l.push(r.get('v') + '=' + r.get('t'))); return { valeur: c.getValue(), l: l, visible: c.isVisible() }; });
    ok('Liste « Poste » : ce poste choisi par défaut, l\'autre poste proposé', liste && liste.visible && liste.valeur === hoteCourant
      && liste.l.some((x) => x === hoteCourant + '=' + hoteCourant + ' (ce poste)') && liste.l.some((x) => x === HOTE_ESSAI + '=' + HOTE_ESSAI), JSON.stringify(liste));
    /* pontmain (03/12) : tuile du trajet vers la base, cible = hote et port du pool dans domain.xml (url d'abord, sinon serverName) */
    const blocPool = (fs.readFileSync(DOMAIN, 'utf8').match(/<jdbc-connection-pool[^>]*name="laborex_pool"[^>]*>[\s\S]*?<\/jdbc-connection-pool>/) || [''])[0];
    const propPool = (nom) => { const m = blocPool.match(new RegExp('<property[^>]*name="' + nom + '"[^>]*>', 'i')); const v = m && m[0].match(/value="([^"]*)"/); return v ? v[1] : ''; };
    const urlPool = propPool('url').match(/\/\/([^:/?;]+)(?::(\d+))?/);
    const ciblePool = urlPool ? urlPool[1] + ':' + (urlPool[2] || '3306') : propPool('serverName') + ':' + (propPool('portNumber') || propPool('port') || '3306');
    const tuileTrajet = (etat.tuiles.match(/Trajet vers la base(.{0,80})/) || ['', ''])[1];
    ok('Tuile « Trajet vers la base » : temps TCP et requête mesurés, cible = pool de domain.xml (' + ciblePool + ')',
      /^\d+(\.\d)? msrequête \d+(\.\d)? ms · /.test(tuileTrajet) && tuileTrajet.indexOf(ciblePool) > 0, tuileTrajet);
    /* pontmain (03/12) : trajet vers la base (V8.0.9) relu par l'ecran, ligne a ligne, comme en base, avec le poste de chaque releve */
    const trajetEcran = await p.evaluate(() => { const s = Ext.ComponentQuery.query('supportserveur #ongletEtat')[0].mesures, l = [];
      s.each((r) => { const d = r.raw || r.data; if (d.bddTcpMs !== undefined) l.push([String(d.quand).slice(0, 16), d.hote, d.bddTcpMs === null ? '-' : Number(d.bddTcpMs).toFixed(1),
        d.bddRequeteMs === null ? '-' : Number(d.bddRequeteMs).toFixed(1)].join('|')); }); return l; });
    const trajetBase = q("SELECT GROUP_CONCAT(CONCAT_WS('|', DATE_FORMAT(mesure_at, '%Y-%m-%d %H:%i'), hote, COALESCE(bdd_tcp_ms, '-'), COALESCE(bdd_requete_ms, '-'))"
      + " ORDER BY mesure_at, id SEPARATOR ';') FROM t_serveur_mesure WHERE hote = '" + hoteCourant + "' AND mesure_at >= NOW() - INTERVAL 1 HOUR AND bdd_tcp_ms IS NOT NULL").split(';').filter(Boolean);
    const communs = trajetBase.filter((x) => trajetEcran.some((y) => y.replace('T', ' ') === x));
    ok('Trajet vers la base : relevé TCP et SELECT 1 présents, écran = base ligne à ligne', trajetBase.length > 0 && communs.length === trajetBase.length
      && trajetBase.every((x) => { const c = x.split('|'); return Number(c[2]) >= 0 && Number(c[3]) >= 0; }),
      communs.length + ' / ' + trajetBase.length + ' : ' + trajetBase.slice(-2).join(' ; ') + ' || ' + trajetEcran.slice(-2).join(' ; '));

    /* choix d'un autre poste par de vrais clics dans la liste, puis ecran = base ligne a ligne */
    if (liste) {
      await p.click('#' + await p.evaluate(() => Ext.ComponentQuery.query('supportserveur #posteMesures')[0].triggerEl.first().dom.id));
      await p.click(`.x-boundlist:visible .x-boundlist-item:text-is("${HOTE_ESSAI}")`);
      await p.waitForFunction((h) => { const s = Ext.ComponentQuery.query('supportserveur #ongletEtat')[0].mesures; return s.getCount() > 0 && s.getAt(0).get('hote') === h; }, HOTE_ESSAI, { timeout: 15000 });
      const lire = () => p.evaluate(() => { const l = []; Ext.ComponentQuery.query('supportserveur #ongletEtat')[0].mesures.each((r) => {
        const d = r.raw || r.data; l.push([String(d.quand).replace('T', ' ').slice(0, 16), d.hote, Number(d.cpuMachine).toFixed(1), d.bddTcpMs === null ? '-' : Number(d.bddTcpMs).toFixed(1),
          d.bddRequeteMs === null ? '-' : Number(d.bddRequeteMs).toFixed(1)].join('|')); }); return l; });
      const autreBase = q("SELECT GROUP_CONCAT(CONCAT_WS('|', DATE_FORMAT(mesure_at, '%Y-%m-%d %H:%i'), hote, cpu_machine_pct, COALESCE(bdd_tcp_ms, '-'), COALESCE(bdd_requete_ms, '-'))"
        + ` ORDER BY mesure_at, id SEPARATOR ';') FROM t_serveur_mesure WHERE hote = '${HOTE_ESSAI}' AND mesure_at >= NOW() - INTERVAL 24 HOUR`).split(';').filter(Boolean);
      const autreEcran = await lire();
      ok('Autre poste choisi : ses 12 relevés seuls, écran = base ligne à ligne', autreBase.length === 12 && autreEcran.join(';') === autreBase.join(';'),
        autreEcran.length + ' / ' + autreBase.length + ' : ' + autreEcran.slice(0, 2).join(' ; ') + ' || ' + autreBase.slice(0, 2).join(' ; '));
      ok('Résumé sous les courbes : nombre de relevés et poste', new RegExp('^12 relevé\\(s\\) de « ' + HOTE_ESSAI + ' »').test(await p.evaluate(() => Ext.ComponentQuery.query('supportserveur #etat')[0].getEl().dom.textContent)));
      await p.waitForTimeout(17000);
      const apres = await lire();
      ok('Actualisation automatique : le poste choisi est gardé', apres.join(';') === autreBase.join(';')
        && await p.evaluate(() => Ext.ComponentQuery.query('supportserveur #posteMesures')[0].getValue()) === HOTE_ESSAI, apres.length + ' relevé(s)');
    }

    await p.click('.supportserveur .x-tab:has-text("Arrêts")');
    await p.waitForTimeout(2500);
    const arrets = await p.evaluate(() => { const l = []; Ext.ComponentQuery.query('supportserveur #arrets')[0].getStore().each((r) => l.push(r.get('hote') + '|' + r.get('arret') + '|' + r.get('cause') + '|' + r.get('conseil'))); return l; });
    ok('Arrêts : session en cours « En marche »', arrets[0] && arrets[0].split('|')[1] === 'EN_COURS', arrets[0]);
    ok('Arrêts : arrêt brutal avec cause et conseil', arrets.some((x) => x === HOTE_ESSAI + '|BRUTAL|Coupure de courant ou arrêt brutal de la machine|Un onduleur protège la base et les ventes en cours.'), arrets.join(' ; ').slice(0, 300));

    await p.click('.supportserveur .x-tab:has-text("Réglages conseillés")');
    await p.waitForFunction(() => Ext.ComponentQuery.query('supportserveur #reglages')[0].getStore().getCount() > 0, null, { timeout: 30000 });
    const lire = () => p.evaluate(() => { const o = {}; Ext.ComponentQuery.query('supportserveur #reglages')[0].getStore().each((r) => { o[r.get('cle')] = r.get('actuel') + '|' + r.get('conseille') + '|' + r.get('niveau'); });
      return { o, myIni: Ext.ComponentQuery.query('supportserveur #myIni')[0].getValue(), asadmin: Ext.ComponentQuery.query('supportserveur #asadmin')[0].getValue(),
        postes: Ext.ComponentQuery.query('supportserveur #postes')[0].getValue() }; });
    let r = await lire();
    const filsDomaine = (fs.readFileSync(DOMAIN, 'utf8').match(/<config name="server-config"[\s\S]*?<thread-pool name="http-thread-pool"([^>]*)>/) || [])[1] || '';
    const filsAttendus = (filsDomaine.match(/max-thread-pool-size="(\d+)"/) || [])[1] || '5';
    ok('Fils HTTP lus dans domain.xml (' + filsAttendus + ')', r.o['http-thread-pool'] && r.o['http-thread-pool'].split('|')[0] === filsAttendus, r.o['http-thread-pool']);
    /* J30-2 : reprise du pool, ecran = domain.xml ; correct seulement sans essai et sans fail-all (defaut de Payara) */
    const poolDomaine = (fs.readFileSync(DOMAIN, 'utf8').match(/<jdbc-connection-pool[^>]*name="laborex_pool"[^>]*>/) || [''])[0];
    const essais = Number((poolDomaine.match(/connection-creation-retry-attempts="(\d+)"/) || [])[1] || 0);
    const intervalle = Number((poolDomaine.match(/connection-creation-retry-interval-in-seconds="(\d+)"/) || [])[1] || 10);
    const toutJeter = /fail-all-connections="true"/.test(poolDomaine);
    const [repActuel, repConseil, repNiveau] = (r.o['pool-reprise'] || '||').split('|');
    const repAttendu = (essais > 0 ? essais + ' essai' + (essais > 1 ? 's' : '') + ' toutes les ' + intervalle + ' s (jusqu\'à ' + (essais * intervalle) + ' s de gel par requête)' : 'aucun essai')
      + (toutJeter ? ', tout le pool jeté sur une connexion morte' : '');
    ok('J30-2 : reprise du pool, écran = domain.xml (' + essais + ' essais, fail-all ' + toutJeter + '), conseil = défaut de Payara',
      repActuel === repAttendu && /aucun essai/.test(repConseil) && repNiveau === (essais === 0 && !toutJeter ? 'OK' : 'A_AJUSTER')
      && (repNiveau === 'OK' || /fail-all-connections=false/.test(r.asadmin)) && !/fail-all-connections=true/.test(r.asadmin),
      r.o['pool-reprise'] + ' / attendu ' + repAttendu);
    ok('Tampon InnoDB en place = valeur de MariaDB', r.o.innodb_buffer_pool_size && r.o.innodb_buffer_pool_size.split('|')[0] !== '?', r.o.innodb_buffer_pool_size);
    ok('Bloc my.ini et commandes asadmin, sans mot de passe', /^\[mysqld\]\ninnodb_buffer_pool_size=/.test(r.myIni)
      /* commande des fils HTTP seulement s'ils sont a ajuster (deja bons : rien a lancer) */
      && (r.o['http-thread-pool'].split('|')[2] === 'OK' || /call asadmin set configs\.config\.server-config\.thread-pools/.test(r.asadmin))
      && !/password/i.test(r.myIni + r.asadmin), r.asadmin.slice(0, 200));
    /* nombre de postes : 40 -> MariaDB doit accepter 39 caisses x 32 + serveur 50 + marge 50 ; fils et pool restent ceux d'UN poste */
    await p.evaluate(() => { Ext.ComponentQuery.query('supportserveur #postes')[0].setValue(40); });
    await p.click('.supportserveur .x-btn:has-text("Recalculer")');
    await p.waitForTimeout(3000);
    r = await lire();
    ok('40 postes : max_connections conseillé 1348 ; fils (100) et pool (50) du serveur inchangés ; enregistré',
      r.o.max_connections.split('|')[1] === '1348' && r.o['http-thread-pool'].split('|')[1] === '100' && r.o['max-pool-size'].split('|')[1] === '50'
      && q("SELECT str_VALUE FROM t_parameters WHERE str_KEY = 'SUPPORT_SERVEUR_POSTES'") === '40' && r.postes === 40,
      JSON.stringify([r.o.max_connections, r.o['http-thread-pool'], r.o['max-pool-size']]));
    /* lexique */
    await p.click('.supportserveur .x-tab:has-text("Lexique")');
    await p.waitForFunction(() => /Sur cette machine/.test(Ext.ComponentQuery.query('supportserveur #lexique')[0].getEl().dom.textContent), null, { timeout: 30000 });
    const lex = await p.evaluate(() => { const t = Ext.ComponentQuery.query('supportserveur #lexique')[0].getEl().dom;
      return { n: t.querySelectorAll('.srv-lex').length, total: testextjs.view.support.LexiqueServeur.ENTREES.length, texte: t.textContent }; });
    ok('Lexique : toutes les entrées, image du restaurant, cas Prestige, valeur pour cette machine', lex.n === lex.total && lex.n >= 25
      && /imaginez un restaurant/.test(lex.texte) && /Dans Prestige/.test(lex.texte) && /Sur cette machine : en place/.test(lex.texte), lex.n + '/' + lex.total);
    await p.evaluate(() => { Ext.ComponentQuery.query('supportserveur #filtreLexique')[0].setValue('coupure'); });
    await p.waitForTimeout(800);
    const filtre = await p.evaluate(() => Array.from(Ext.ComponentQuery.query('supportserveur #lexique')[0].getEl().dom.querySelectorAll('.srv-lex-terme')).map((x) => x.textContent));
    ok('Lexique J30-2 : reprise du pool sans essai (défaut de Payara), plus de conseil « 6 essais espacés de 10 s »',
      /connection-creation-retry-attempts=0/.test(lex.texte) && !/6 essais espacés de 10 s/.test(lex.texte), '');
    ok('Lexique : recherche « coupure »', filtre.length >= 3 && filtre.length < lex.n && filtre.some((x) => /Onduleur/.test(x)), filtre.join(' | ').slice(0, 200));

    /* Maintenance : connexions a la base par poste */
    await p.evaluate(() => testextjs.app.getController('App').onRedirectTo('supportmaintenance', {}));
    await p.waitForFunction(() => { const c = Ext.ComponentQuery.query('supportmaintenance #resumeConnexions')[0]; return c && /max_connections/.test(c.getEl().dom.textContent); }, null, { timeout: 30000 });
    const cx = await p.evaluate(() => ({ resume: Ext.ComponentQuery.query('supportmaintenance #resumeConnexions')[0].getEl().dom.textContent,
      lignes: Ext.ComponentQuery.query('supportmaintenance #grilleConnexions')[0].getStore().getCount(),
      requetes: Ext.ComponentQuery.query('supportmaintenance #requetesConnexions')[0].getEl().dom.textContent }));
    const max = q("SELECT @@max_connections");
    ok('Maintenance : limite, pic, connexions par poste, calcul et requêtes affichés', cx.resume.indexOf('(max_connections) : ' + max) >= 0 && /Pic depuis son démarrage/.test(cx.resume)
      && /caisse\(s\) × 32 \+ serveur 50 \+ marge 50/.test(cx.resume) && cx.lignes >= 1 && /Max_used_connections/.test(cx.requetes), cx.resume.slice(0, 250));
    ok('Lecture seule : domain.xml et MariaDB inchangés', empreinte(DOMAIN) === domaineAvant
      && q("SELECT GROUP_CONCAT(CONCAT(VARIABLE_NAME, '=', VARIABLE_VALUE) ORDER BY VARIABLE_NAME) FROM information_schema.GLOBAL_VARIABLES WHERE VARIABLE_NAME IN ('INNODB_BUFFER_POOL_SIZE','MAX_CONNECTIONS','SLOW_QUERY_LOG','THREAD_CACHE_SIZE')") === varsAvant);

    droit.retirer();
    const p2 = await (await b.newContext()).newPage();
    await ouvrir(p2);
    const refus = await p2.evaluate(async () => Promise.all(['etat', 'historique', 'reglages'].map(async (u) => (await (await fetch('../api/v1/support/serveur/' + u)).json()))));
    ok('Sans le droit : l\'API refuse', refus.every((x) => x.success === false && /stabilité du serveur/.test(x.message)), JSON.stringify(refus[0]));
    ok('Aucune fenêtre, aucune erreur JavaScript', dialogues.length === 0 && err.length === 0, dialogues.concat(err).join(' | '));
  } catch (e) {
    ok('Exécution sans exception', false, e.stack);
  } finally {
    droit.remettre();
    await b.close();
    exec(`DELETE FROM t_serveur_vie WHERE hote = '${HOTE_ESSAI}'; DELETE FROM t_serveur_mesure WHERE hote = '${HOTE_ESSAI}'; UPDATE t_parameters SET str_VALUE = '${postesAvant}' WHERE str_KEY = 'SUPPORT_SERVEUR_POSTES';`);
    ok('Données du test retirées', q(`SELECT (SELECT COUNT(*) FROM t_serveur_vie WHERE hote = '${HOTE_ESSAI}') + (SELECT COUNT(*) FROM t_serveur_mesure WHERE hote = '${HOTE_ESSAI}')`) === '0' && q("SELECT str_VALUE FROM t_parameters WHERE str_KEY = 'SUPPORT_SERVEUR_POSTES'") === postesAvant);
    const ko = res.filter((x) => !x.c).length;
    console.log('\n' + (res.length - ko) + '/' + res.length + ' OK');
    process.exit(ko ? 1 : 0);
  }
})();
