/* DIAGNOSTIC DU POSTE DANS L'ECRAN SANTE (12/12)
 *
 * Le collecteur de poste (outils/diagnostic/collecter-poste.ps1) est lance par le bouton « Diagnostic du poste » de
 * l'ecran Sante, ouvert par son menu. Le test controle : le bouton porte l'etat (aucune fenetre), un seul diagnostic a
 * la fois, l'ecran = la reponse du serveur = le fichier telecharge = le rapport ecrit dans logs/diagnostic-poste
 * (rapprochement), aucun secret, ni ecriture en base (bilan), et l'ecran entier a 1280x600, 1366x768 et 1920x1080.
 *
 * Usage : BASE=http://localhost:13090/prestige E2E_DOMAINE=domain6 PAYARA_DOMAINE=D:/payara5/payara5/glassfish/domains/domain6
 *         node support/test-diagnostic-poste-1212.js
 */
const { chromium } = require('playwright-core');
const ENV_E2E = require('../outils/poste');
const { connexion, ouvrirMenu, cliquer } = require('../outils/vues');
const { execFileSync } = require('child_process');
const fs = require('fs');
const path = require('path');

const URL = (process.env.BASE || 'http://localhost:8080/prestige').replace(/\/$/, '');
const DOMAINE = process.env.E2E_DOMAINE || 'domain1';
const VERROU = 'D:/projet/p3/verrou-tests-ecran-' + DOMAINE;
const DOSSIER = path.join(process.env.PAYARA_DOMAINE || '', 'logs', 'diagnostic-poste');
const q = (s) => execFileSync('mariadb', [...ENV_E2E.MARIADB, ENV_E2E.BASE, '-sN', '-e', s], { encoding: 'utf8' }).trim();
const res = [];
function ok(n, c, d) { res.push({ n, c: !!c }); console.log((c ? 'PASS' : 'FAIL') + '  ' + n + (d !== undefined && d !== '' ? '  [' + String(d).slice(0, 400) + ']' : '')); }
const fichiers = () => (fs.existsSync(DOSSIER) ? fs.readdirSync(DOSSIER).filter((f) => /^diagnostic-.*\.txt$/.test(f)) : []);
/* retour de Codex : une requete en echec fait echouer le bilan ; empreinte des lignes, pas seulement leur nombre */
const TABLES = ['t_event_log', 't_parameters', 't_user'];
const comptes = () => TABLES.map((t) => t + '=' + q('CHECKSUM TABLE ' + t).split('\t').pop()).join(' ');

(async () => {
  let verrou = false;
  if (fs.existsSync(VERROU) && !process.env.VERROU_DEJA_PRIS) { console.log('ERREUR: verrou ' + VERROU + ' deja pris'); process.exit(2); }
  if (!fs.existsSync(VERROU)) { fs.mkdirSync(VERROU); verrou = true; }
  let b = null;
  try {
    b = await ENV_E2E.lancer(chromium);
    const avantFichiers = fichiers();
    const ctx = await b.newContext({ viewport: { width: 1366, height: 768 }, acceptDownloads: true });
    const p = await ctx.newPage();
    const sans = [];
    for (const [m, u] of [['get', '/poste'], ['post', '/poste'], ['get', '/poste/fichier']]) { sans.push((await p.request[m](URL + '/api/v1/support/diagnostic' + u)).status()); }
    ok('Sans session : 401 sur les trois routes', sans.every((x) => x === 401), sans.join(','));
    /* retour de Codex : un compte sans l'ecran Sante ne lance ni ne lit le diagnostic */
    const ctxC = await b.newContext({ viewport: { width: 1366, height: 768 } });
    const pc = await ctxC.newPage();
    await connexion(pc, ENV_E2E.LOGIN, 'e2etest');
    const sansDroit = await pc.evaluate(async () => { const o = [];
      for (const [m, u] of [['GET', 'poste'], ['POST', 'poste'], ['GET', 'poste/fichier']]) { o.push((await fetch('../api/v1/support/diagnostic/' + u, { method: m })).status); } return o; });
    ok('Compte sans droit Sante : 403 sur les trois routes', sansDroit.every((x) => x === 403), sansDroit.join(','));
    await ctxC.close();
    await connexion(p, ENV_E2E.LOGIN_SUPPORT, 'e2etest');
    /* bilan de la base pris apres la connexion (qui ecrit sa propre trace) */
    const avantBase = comptes();
    await ouvrirMenu(p, 'CENTRE DE SUPPORT', 'Santé application');
    await p.waitForFunction(() => { const c = Ext.ComponentQuery.query('supportsante #santeContent')[0]; return c && !/Chargement/.test(c.getEl().dom.textContent); }, null, { timeout: 30000 });
    ok('Ecran ouvert par le menu, bouton visible', await p.evaluate(() => Ext.ComponentQuery.query('supportsante #btnDiagPoste')[0].isVisible(true)));
    ok('Bouton de telechargement masque avant le diagnostic', await p.evaluate(() => !Ext.ComponentQuery.query('supportsante #btnDiagPosteFichier')[0].isVisible(true)));

    const t0 = Date.now();
    await cliquer(p, 'supportsante #btnDiagPoste');
    await p.waitForFunction(() => /en cours/.test(Ext.ComponentQuery.query('supportsante #btnDiagPoste')[0].getText()), null, { timeout: 5000 });
    const pendant = await p.evaluate(() => { const b = Ext.ComponentQuery.query('supportsante #btnDiagPoste')[0];
      const fen = Ext.ComponentQuery.query('window').filter((w) => w.isVisible() && !w.isXType('tooltip'));
      return { texte: b.getText(), inactif: b.isDisabled(), fenetres: fen.length }; });
    ok('Le bouton porte l etat, inactif, aucune fenetre', pendant.inactif && pendant.fenetres === 0, JSON.stringify(pendant));
    const second = await p.evaluate(async () => (await fetch('../api/v1/support/diagnostic/poste', { method: 'POST' })).json());
    ok('Un seul diagnostic a la fois (second lancement refuse)', second.lance === false && second.etat === 'en cours', JSON.stringify(second).slice(0, 120));

    await p.waitForFunction(() => /Diagnostic du poste/.test(Ext.ComponentQuery.query('supportsante #posteContent')[0].getEl().dom.textContent)
      && !Ext.ComponentQuery.query('supportsante #btnDiagPoste')[0].isDisabled(), null, { timeout: 240000, polling: 1000 });
    const duree = Math.round((Date.now() - t0) / 1000);
    const srv = await p.evaluate(async () => (await fetch('../api/v1/support/diagnostic/poste')).json());
    ok('Diagnostic termine (' + duree + ' s, plafond 200 s)', srv.etat === 'fini' && duree <= 200, srv.etat + ' ' + srv.erreur);
    const ecran = await p.evaluate(() => { const d = Ext.ComponentQuery.query('supportsante #posteContent')[0].getEl().dom;
      return { anomalies: Array.from(d.querySelectorAll('.diag-poste-anomalies li')).map((l) => l.textContent),
        parties: Array.from(d.querySelectorAll('.diag-poste-partie')).map((x) => ({ titre: x.querySelector('summary').textContent, lignes: x.querySelector('pre').textContent.split('\n') })),
        texte: d.textContent }; });
    const rap = srv.rapport || { parties: [], anomalies: [] };
    const titres = rap.parties.map((x) => x.titre);
    ok('Parties attendues', ['PAYARA', 'SYSTEME', 'ANTIVIRUS', 'RESEAU', 'MARIADB LOCALE'].every((t) => titres.includes(t)), titres.join(','));
    ok('Rapprochement ecran = serveur : parties et lignes', JSON.stringify(ecran.parties.map((x) => [x.titre, x.lignes]))
      === JSON.stringify(rap.parties.map((x) => [x.titre, x.lignes])));
    ok('Rapprochement ecran = serveur : anomalies (' + rap.anomalies.length + ')', ecran.anomalies.length === rap.anomalies.length
      && rap.anomalies.every((a, i) => ecran.anomalies[i] === a.partie + ' : ' + a.ligne), ecran.anomalies.length);
    ok('Ecran : date et utilisateur', ecran.texte.includes(srv.fin) && ecran.texte.includes(ENV_E2E.LOGIN_SUPPORT));

    ok('Bouton de telechargement visible apres le diagnostic', await p.evaluate(() => Ext.ComponentQuery.query('supportsante #btnDiagPosteFichier')[0].isVisible(true)));
    /* retour de Codex : le fichier est obtenu par un vrai clic sur le bouton */
    const [tele] = await Promise.all([p.waitForEvent('download', { timeout: 30000 }), cliquer(p, 'supportsante #btnDiagPosteFichier')]);
    const fichierTexte = fs.readFileSync(await tele.path(), 'utf8');
    const rf = { status: () => 200 };
    const lignesFichier = fichierTexte.split(/\r?\n/).map((l) => l).filter((l) => l.trim() !== '');
    const lignesSrv = [].concat(...rap.parties.map((x) => x.lignes));
    ok('Rapprochement serveur = fichier telecharge', rf.status() === 200 && lignesSrv.every((l) => lignesFichier.includes(l))
      && lignesFichier.filter((l) => !/^=== .* ===$/.test(l.trim())).length === lignesSrv.length, lignesSrv.length + ' / ' + lignesFichier.length);
    const nouveaux = fichiers().filter((f) => !avantFichiers.includes(f));
    const disque = nouveaux.length ? fs.readFileSync(path.join(DOSSIER, nouveaux[0]), 'utf8').replace(/^\uFEFF/, '') : '';
    ok('Bilan : un seul rapport ecrit dans logs/diagnostic-poste', nouveaux.length === 1, nouveaux.join(','));
    ok('Rapprochement fichier du poste = fichier telecharge', disque.split(/\r?\n/).filter((l) => l.trim()).join('\n') === lignesFichier.join('\n'));
    ok('Aucun secret (mot de passe, jeton) dans l ecran ni le fichier', !/(pass(word|wd)?|pwd|secret|token|jeton)\s*[=:]/i.test(ecran.texte + fichierTexte));
    ok('Bilan : rien d ecrit en base', comptes() === avantBase, avantBase + ' / ' + comptes());

    for (const [w, h] of [[1280, 600], [1366, 768], [1920, 1080]]) {
      await p.setViewportSize({ width: w, height: h });
      await p.waitForTimeout(400);
      const g = await p.evaluate(() => { const pan = Ext.ComponentQuery.query('supportsante')[0];
        const vis = (id) => { const c = pan.down(id); const r = c.getEl().dom.getBoundingClientRect();
          const x = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2); return r.width > 0 && r.bottom <= innerHeight && c.getEl().dom.contains(x); };
        const parts = pan.getEl().dom.querySelectorAll('.diag-poste-partie'); const der = parts[parts.length - 1];
        der.scrollIntoView({ block: 'end' });
        const r = der.querySelector('summary').getBoundingClientRect();
        const x = document.elementFromPoint(r.left + 10, r.top + r.height / 2);
        return { boutons: vis('#btnDiagPoste') && vis('#btnDiagPosteFichier') && vis('#btnActualiser'), derniere: r.bottom <= innerHeight && r.top >= 0 && der.contains(x) }; });
      ok('Ergonomie ' + w + 'x' + h + ' : boutons visibles, derniere partie atteinte', g.boutons && g.derniere, JSON.stringify(g));
      if (w === 1280) {
        const id = await p.evaluate(() => { const d = Ext.ComponentQuery.query('supportsante')[0].getEl().dom.querySelectorAll('.diag-poste-partie'); return d.length; });
        await p.locator('.diag-poste-partie summary').last().click();
        ok('1280x600 : une partie s ouvre d un clic', await p.evaluate(() => { const d = document.querySelectorAll('.diag-poste-partie'); return d[d.length - 1].open; }), id);
      }
    }
    await ctx.close();
  } catch (e) {
    console.log('ERREUR: ' + e.message.split('\n')[0]);
    res.push({ n: 'exception', c: false });
  } finally {
    if (b) { await b.close().catch(() => {}); }
    if (verrou) { fs.rmSync(VERROU, { recursive: true, force: true }); }
  }
  const n = res.filter((x) => x.c).length;
  console.log(n + '/' + res.length + ' ' + (n === res.length ? 'PASS' : 'FAIL'));
  process.exit(n === res.length ? 0 : 1);
})();
