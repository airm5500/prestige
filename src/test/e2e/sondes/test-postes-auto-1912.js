/*
 * POSTES « AUTO- » D'UNE MEME CAISSE (demande du 19/12) : vrai navigateur, vrais clics, vrai journal de la sonde.
 *
 * Le journal du jour du Payara (logs/sonde-gels-AAAA-MM-JJ.log) recoit des releves d'essai, tels que SondeGelsRessource
 * les ecrit (poste, posteSource, adresse) :
 *   - deux identifiants auto a 192.0.2.50 (2 et 3 gels, un releve vu deux fois) : une ligne « Caisse 192.0.2.50 (auto) » ;
 *   - un poste saisi a la meme adresse : jamais regroupe ;
 *   - un identifiant auto seul a 192.0.2.51 : reste seul ;
 *   - deux identifiants auto a fe80::1%3 (IPv6 de lien local) : jamais regroupes ;
 *   - un identifiant vu a 192.0.2.52 puis 192.0.2.53 (DHCP) et un autre a 192.0.2.53 : pas de regroupement.
 * Le journal de la veille recoit un ancien identifiant a 192.0.2.50 (« identifiant renouvele ») et un a 192.0.2.99
 * (« sans releve »).
 *
 *   A. Rapprochement journal = grille (donnees et texte) = detail (gels, resume) = page HTML telechargee.
 *   B. Ergonomie de l'ecran complet a 1280 x 600, 1366 x 768 et 1920 x 1080 avec le rappel « Ce poste » affiche.
 *   C. Bilan : les lignes d'essai retirees des deux journaux, et elles seules ; rien en base.
 *
 * Usage : BASE=http://localhost:15090/prestige E2E_DOMAINE=domain8 DB_TEST=providence E2E_BASE_LIBRE=1 \
 *         PAYARA_DOMAINE=D:/payara5/payara5/glassfish/domains/domain8 node sondes/test-postes-auto-1912.js
 */
const fs = require('fs');
const path = require('path');
const { execFileSync } = require('child_process');
const { chromium } = require('playwright-core');
const { verrouiller, leverVerrous } = require('../gels-vente/commun-gels');
const ENV_E2E = require('../outils/poste');
const { connexion, ouvrirMenu, saisirPeriode } = require('../outils/vues');
const privilegeEssai = require('../support/privilege-essai');

const res = [];
function ok(n, c, d) { res.push({ n, c: !!c }); console.log((c ? 'PASS' : 'FAIL') + '  ' + n + (d !== undefined && d !== '' ? '  [' + String(d).slice(0, 600) + ']' : '')); }
const q = (s) => execFileSync('mariadb', [...ENV_E2E.MARIADB, '--default-character-set=utf8mb4', ENV_E2E.BASE, '-sN', '-e', s], { encoding: 'utf8' }).replace(/\r/g, '').trim();
const exec = (s) => execFileSync('mariadb', [...ENV_E2E.MARIADB, '--default-character-set=utf8mb4', ENV_E2E.BASE, '-e', s], { encoding: 'utf8' });
const LOGIN = ENV_E2E.LOGIN_SUPPORT;
const droit = privilegeEssai(q, exec, LOGIN, 'P_SM_SUPPORT_SERVEUR');

const d2 = (n) => String(n).padStart(2, '0');
const iso = (d) => d.getFullYear() + '-' + d2(d.getMonth() + 1) + '-' + d2(d.getDate());
const maintenant = new Date();
const JOUR = iso(maintenant), HIER = iso(new Date(maintenant.getTime() - 86400000));
const FR = JOUR.slice(8, 10) + '/' + JOUR.slice(5, 7) + '/' + JOUR.slice(0, 4);
const LOGS = path.join(ENV_E2E.PAYARA_DOMAINE, 'logs');
const F_JOUR = path.join(LOGS, 'sonde-gels-' + JOUR + '.log'), F_HIER = path.join(LOGS, 'sonde-gels-' + HIER + '.log');
const ID = { a: 'auto-zz19a001', b: 'auto-zz19b002', seul: 'auto-zz19c003', v6a: 'auto-zz19d004', v6b: 'auto-zz19e005', dhcp: 'auto-zz19f006', voisin: 'auto-zz19g007', ancien: 'auto-zz19h008', perdu: 'auto-zz19i009' };
const SAISI = 'ZZE2E-SAISI-1912';
const GROUPE = 'Caisse 192.0.2.50 (auto)';
let n = 0;
function releve(jour, poste, source, adresse, gels, heure) {
  n++;
  const g = [];
  for (let i = 0; i < gels; i++) { g.push({ dureeMs: 700 + 100 * i, heure: heure || '11:2' + i + ':00', cause: 'grille', ecran: 'zze2e', moment: 'action' }); }
  return JSON.stringify({ date: jour + 'T11:00:0' + (n % 10), poste, posteSource: source, adresse, onglet: 'zze2e' + n, sequence: 1,
    chargement: { id: 'zze2ech' + n, numero: 1, heure: '10:00:00' }, cumul: { gels }, gels: g, utilisateur: 'e2e-sa', serveur: 'ZZE2E', domaine: 'domain8' });
}
const LIGNES_JOUR = [];
const doublon = releve(JOUR, ID.a, 'auto', '192.0.2.50', 2);
LIGNES_JOUR.push(doublon, doublon, releve(JOUR, ID.b, 'auto', '192.0.2.50', 3), releve(JOUR, SAISI, 'saisi', '192.0.2.50', 1),
  releve(JOUR, ID.seul, 'auto', '192.0.2.51', 1), releve(JOUR, ID.v6a, 'auto', 'fe80::1%3', 1), releve(JOUR, ID.v6b, 'auto', 'fe80::1%3', 2),
  releve(JOUR, ID.dhcp, 'auto', '192.0.2.52', 1), releve(JOUR, ID.dhcp, 'auto', '192.0.2.53', 1), releve(JOUR, ID.voisin, 'auto', '192.0.2.53', 1));
const LIGNES_HIER = [releve(HIER, ID.ancien, 'auto', '192.0.2.50', 0), releve(HIER, ID.perdu, 'auto', '192.0.2.99', 0)];
/* fichier absent : null ; toute autre erreur de lecture remonte (jamais une chaine vide qui ferait passer le bilan) */
const lire = (f) => { try { return fs.readFileSync(f, 'utf8'); } catch (e) { if (e.code === 'ENOENT') { return null; } throw e; } };
let AVANT = null;

(async () => {
  const erreurs = [], dialogues = [];
  let b = null, empreinte = null;
  verrouiller('test-postes-auto-1912');
  try {
    droit.remettre();
    AVANT = { jour: lire(F_JOUR), hier: lire(F_HIER) };
    /* empreinte du contenu (pas seulement du nombre de lignes) des tables touchees par le droit d'essai */
    empreinte = q('CHECKSUM TABLE t_role_privelege, t_parameters');
    droit.accorder();

    b = await ENV_E2E.lancer(chromium);
    const ctx = await b.newContext({ viewport: { width: 1280, height: 600 }, acceptDownloads: true });
    const p = await ctx.newPage();
    p.on('dialog', (d) => { dialogues.push(d.message()); d.dismiss().catch(() => {}); });
    p.on('pageerror', (e) => erreurs.push(String(e.message)));
    await connexion(p, LOGIN, 'e2etest');
    await p.evaluate(() => { window.__fenetres = []; Ext.util.Observable.observe(Ext.window.Window, { show: (w) => window.__fenetres.push(w.title || w.xtype) }); });
    await ouvrirMenu(p, 'CENTRE DE SUPPORT', 'Stabilité du serveur');
    await p.waitForFunction(() => Ext.ComponentQuery.query('supportserveur').some((c) => c.isVisible(true)), null, { timeout: 60000 });
    await p.locator('.supportserveur .x-tab').filter({ hasText: 'Rapport du jour' }).first().click();
    await p.waitForTimeout(1500);
    await saisirPeriode(p, 'supportserveur #rjAu', FR, FR);
    await p.waitForTimeout(300);
    /* etat initial independant : rapport affiche AVANT l'ajout des lignes d'essai (Codex C.2) */
    const per0 = p.waitForResponse((r) => /\/support\/serveur\/rapport-jour\?/.test(r.url()), { timeout: 120000 });
    await p.locator('.supportserveur .x-btn').filter({ hasText: 'Afficher' }).first().click();
    const P0 = await (await per0).json();
    ok('A. etat initial lu (reponse complete)', !!P0 && Array.isArray(P0.postes) && Array.isArray(P0.jours), JSON.stringify(P0).slice(0, 200));
    await p.waitForTimeout(800);
    fs.appendFileSync(F_JOUR, LIGNES_JOUR.join('\n') + '\n');
    fs.appendFileSync(F_HIER, LIGNES_HIER.join('\n') + '\n');
    const per = p.waitForResponse((r) => /\/support\/serveur\/rapport-jour\?/.test(r.url()), { timeout: 120000 });
    const det = p.waitForResponse((r) => r.url().indexOf('/support/serveur/rapport-jour/' + JOUR) >= 0, { timeout: 120000 });
    await p.locator('.supportserveur .x-btn').filter({ hasText: 'Afficher' }).first().click();
    const P = await (await per).json();
    const D = (await (await det).json()).rapport;
    await p.waitForTimeout(800);

    /* ---------- A. journal = grille ---------- */
    const ligne = (nom) => (P.postes || []).find((x) => x.poste === nom);
    const g = ligne(GROUPE);
    ok('A. une seule ligne « Caisse 192.0.2.50 (auto) »', (P.postes || []).filter((x) => x.poste === GROUPE).length === 1, (P.postes || []).map((x) => x.poste).join(', '));
    ok('A. ligne regroupee : adresse et identifiants', g && g.adresse === '192.0.2.50' && JSON.stringify(g.regroupes) === JSON.stringify([ID.a, ID.b]), JSON.stringify(g));
    ok('A. ligne regroupee : gels = 2 + 3, releve vu deux fois compte une fois (2 releves)', g && g.gels === 5 && g.releves === 2 && g.pireGelMs === 900, g && [g.gels, g.releves, g.pireGelMs].join('/'));
    ok('A. identifiants regroupes absents comme lignes seules', !ligne(ID.a) && !ligne(ID.b));
    ok('A. poste saisi a la meme adresse : jamais regroupe', ligne(SAISI) && ligne(SAISI).gels === 1 && !ligne(SAISI).regroupes);
    ok('A. identifiant seul a son adresse : reste seul', ligne(ID.seul) && ligne(ID.seul).gels === 1 && !ligne(ID.seul).regroupes);
    ok('A. IPv6 de lien local : jamais regroupe', ligne(ID.v6a) && ligne(ID.v6b) && ligne(ID.v6b).gels === 2);
    ok('A. adresse changee (DHCP) : pas de regroupement', ligne(ID.dhcp) && ligne(ID.dhcp).gels === 2 && ligne(ID.voisin) && ligne(ID.voisin).gels === 1);
    const G = await p.evaluate(() => { const g = Ext.ComponentQuery.query('supportserveur #rjPostes')[0];
      return Array.from(g.getView().getEl().dom.querySelectorAll('.x-grid-row')).map((n) => Array.from(n.querySelectorAll('.x-grid-cell-inner')).map((c) => c.textContent.trim())); });
    const tg = G.find((t) => t.some((c) => c.indexOf(GROUPE) === 0)) || [];
    const ip = tg.findIndex((c) => c.indexOf(GROUPE) === 0);
    ok('A. grille (texte) : nom, identifiants regroupes et gels', ip >= 0 && tg[ip].indexOf(ID.a + ', ' + ID.b) > 0 && tg[ip + 2] === '5', tg.join(' | '));
    const totalJournal = 2 + 3 + 1 + 1 + 1 + 2 + 1 + 1 + 1;
    const essai = [GROUPE, SAISI].concat(Object.values(ID));
    const attendues = [GROUPE, SAISI, ID.seul, ID.v6a, ID.v6b, ID.dhcp, ID.voisin];
    ok('A. lignes d\'essai exactes : chacune une fois, rien d\'autre', attendues.every((n) => (P.postes || []).filter((x) => x.poste === n).length === 1)
      && (P.postes || []).filter((x) => essai.indexOf(x.poste) >= 0).length === attendues.length, (P.postes || []).map((x) => x.poste).join(', '));
    const etrangeres0 = (P0.postes || []).filter((x) => essai.indexOf(x.poste) < 0);
    const delta = etrangeres0.reduce((a, x) => { const y = ligne(x.poste); return a + (y ? y.gels - x.gels : -x.gels); }, 0);
    const nouvellesEtrangeres = (P.postes || []).filter((x) => essai.indexOf(x.poste) < 0 && !etrangeres0.some((y) => y.poste === x.poste)).reduce((a, x) => a + x.gels, 0);
    ok('A. lignes etrangeres de l\'etat initial toutes presentes, jamais diminuees', etrangeres0.every((x) => ligne(x.poste) && ligne(x.poste).gels >= x.gels));
    const t0 = P0.jours && P0.jours[0] ? P0.jours[0].totaux.gels : 0;
    ok('A. totaux du jour = etat initial + ' + totalJournal + ' gels d\'essai', P.jours[0].totaux.gels === t0 + totalJournal + delta + nouvellesEtrangeres, P.jours[0].totaux.gels + ' / ' + t0 + '+' + totalJournal + '+' + (delta + nouvellesEtrangeres));

    /* ---------- A. detail ---------- */
    ok('A. detail : gels de la caisse sous le nom regroupe', (D.gels || []).filter((x) => x.poste === GROUPE).length === 5 && !(D.gels || []).some((x) => x.poste === ID.a || x.poste === ID.b));
    ok('A. detail : identifiant renouvele, jamais « sans releve »', (D.postesRenouveles || []).some((x) => x.poste === ID.ancien && x.adresse === '192.0.2.50'
      && JSON.stringify(x.nouveaux) === JSON.stringify([ID.a, ID.b])) && (D.postesSansReleve || []).indexOf(ID.ancien) < 0, JSON.stringify(D.postesRenouveles));
    ok('A. detail : ancien identifiant d\'une autre adresse reste « sans releve »', (D.postesSansReleve || []).indexOf(ID.perdu) >= 0);
    const resume = await p.evaluate(() => Ext.ComponentQuery.query('supportserveur #rjResume')[0].el.dom.textContent);
    ok('A. resume affiche : identifiant renouvele et rappel « Ce poste »', resume.indexOf('Identifiants renouvelés : ' + ID.ancien + ' (192.0.2.50, désormais ' + ID.a + ', ' + ID.b + ')') >= 0
      && /Ce poste/.test(resume) && resume.indexOf(ID.ancien, resume.indexOf('sans relevé')) < 0, resume.slice(0, 400));
    const aide = await p.evaluate(() => Ext.ComponentQuery.query('supportserveur #rjAide')[0].el.dom.textContent);
    ok('A. ecran : rappel de nommer la caisse dans « Ce poste », limite DHCP dite', /nommer la caisse dans « Ce poste »/.test(aide) && /DHCP/.test(aide));
    await p.locator('#' + await p.evaluate(() => Ext.ComponentQuery.query('supportserveur #rjDetail')[0].getId()) + ' .x-tab').filter({ hasText: 'Gels' }).first().click();
    const gelsGrille = await p.evaluate((n) => Ext.ComponentQuery.query('supportserveur #rjGels')[0].getStore().getRange().filter((r) => r.get('poste') === n).length, GROUPE);
    ok('A. grille des gels = detail (5 gels de la caisse)', gelsGrille === 5, gelsGrille);

    /* ---------- A. page telechargee ---------- */
    const tel = p.waitForEvent('download', { timeout: 60000 });
    await p.locator('.supportserveur .x-btn').filter({ hasText: 'Télécharger' }).first().click();
    const html = fs.readFileSync(await (await tel).path(), 'utf8');
    ok('A. page : caisse regroupee et ses identifiants', html.indexOf(GROUPE + ' regroupe : ' + ID.a + ', ' + ID.b) >= 0);
    ok('A. page : identifiant renouvele', html.indexOf('Identifiants renouvelés : ' + ID.ancien + ' (192.0.2.50, désormais ' + ID.a + ', ' + ID.b + ')') >= 0);
    const rangee = (html.match(/<tr>[\s\S]*?<\/tr>/g) || []).find((t) => t.indexOf('<td>' + GROUPE + '</td>') >= 0) || '';
    ok('A. page : ligne de la caisse avec 5 gels', /<td>Caisse 192\.0\.2\.50 \(auto\)<\/td><td>5<\/td>/.test(rangee), rangee.slice(0, 200));

    /* ---------- B. ergonomie ---------- */
    for (const [w, h] of [[1280, 600], [1366, 768], [1920, 1080]]) {
      await p.setViewportSize({ width: w, height: h });
      await p.waitForTimeout(700);
      const box = await p.evaluate(() => Ext.ComponentQuery.query('supportserveur #rjPostes')[0].getView().getEl().dom.getBoundingClientRect().toJSON());
      await p.mouse.move(box.x + 40, box.y + 20);
      for (let i = 0; i < 15; i++) { await p.mouse.wheel(0, 300); await p.waitForTimeout(40); }
      const E = await p.evaluate(() => {
        const o = Ext.ComponentQuery.query('supportserveur #ongletRapportJour')[0], v = o.down('#rjPostes').getView().getEl().dom;
        const gr = o.down('#rjPostes'), st = gr.getStore(), rows = v.querySelectorAll('.x-grid-row'), last = rows[rows.length - 1];
        /* la derniere ligne visible est le dernier enregistrement du magasin (Codex C.2) */
        const dernierNoeud = st.getCount() ? gr.getView().getNode(st.getAt(st.getCount() - 1)) : null;
        const dessus = (el) => { const x = el.getBoundingClientRect(); const e = document.elementFromPoint(x.left + x.width / 2, x.top + x.height / 2); return !!e && (el.contains(e) || e === el); };
        return { boutons: dessus(o.down('#rjAfficher').el.dom) && dessus(o.down('#rjTelecharger').el.dom), bas: o.down('#rjTelecharger').el.dom.getBoundingClientRect().bottom,
          derniere: !!last && last === dernierNoeud && last.getBoundingClientRect().bottom <= v.getBoundingClientRect().bottom + 1, grille: v.getBoundingClientRect().height,
          detail: o.down('#rjDetail').getHeight(), aide: o.down('#rjAide').getHeight() };
      });
      ok('B. ' + w + 'x' + h + ' : Afficher et Télécharger visibles et cliquables', E.boutons && E.bas <= h, JSON.stringify(E));
      ok('B. ' + w + 'x' + h + ' : molette jusqu\'a la derniere ligne de la grille', E.derniere && E.grille >= 60, E.grille);
      ok('B. ' + w + 'x' + h + ' : detail d\'au moins 150 px', E.detail >= 150, E.detail);
    }
    const fen = await p.evaluate(() => window.__fenetres);
    ok('B. aucune fenetre ni boite de message', dialogues.length === 0 && fen.length === 0, dialogues.concat(fen).join(' | '));
    ok('B. aucune erreur JavaScript', erreurs.length === 0, erreurs.join(' | '));
  } catch (e) {
    ok('deroulement', false, e.stack);
  } finally {
    if (b) { await b.close().catch(() => {}); }
    const net = [];
    /* retire exactement les lignes d'essai (et elles seules), meme si d'autres ont ete ajoutees depuis */
    /*
     * retire exactement les lignes d'essai (et elles seules) : ecriture dans un fichier voisin puis remplacement ;
     * si le journal a grossi entre la lecture et le remplacement (ligne legitime du Payara), on recommence ;
     * un journal absent au depart et vide apres retrait est supprime (Codex C.3, 19/12)
     */
    const retirer = (f, lignes, absent) => {
      for (let essai = 0; essai < 10; essai++) {
        const t = lire(f);
        if (t === null) { return; }
        const reste = lignes.slice();
        const garde = t.split('\n').filter((l) => { const i = reste.indexOf(l); if (i >= 0) { reste.splice(i, 1); return false; } return true; });
        const texte = garde.join('\n');
        /* fichier voisin propre au test, cree en exclusif (jamais un fichier existant ecrase), toujours retire */
        const tmp = f + '.zze2e-' + process.pid + '-' + essai;
        /* retire seulement si ce test l'a cree : un fichier deja present (EEXIST) n'est jamais supprime (Codex C.3) */
        let cree = false;
        try {
          const fd = fs.openSync(tmp, 'wx');
          cree = true;
          try { fs.writeSync(fd, texte); } finally { fs.closeSync(fd); }
          /* derniere verification au plus pres du remplacement : taille et contenu inchanges */
          if (fs.statSync(f).size !== Buffer.byteLength(t) || lire(f) !== t) { continue; }
          if (absent && texte.trim() === '') { fs.unlinkSync(f); return; }
          fs.renameSync(tmp, f);
          return;
        } finally {
          if (cree) { fs.rmSync(tmp, { force: true }); }
        }
      }
      throw new Error('journal ' + path.basename(f) + ' modifie sans arret pendant le nettoyage');
    };
    /* chaque journal a son propre essai : l'echec de l'un n'empeche jamais l'autre */
    try { if (AVANT) { retirer(F_JOUR, LIGNES_JOUR, AVANT.jour === null); } } catch (e) { net.push('journal du jour : ' + e.message); }
    try { if (AVANT) { retirer(F_HIER, LIGNES_HIER, AVANT.hier === null); } } catch (e) { net.push('journal de la veille : ' + e.message); }
    try { droit.reprendre(); } catch (e) { net.push('droit : ' + e.message); }
    ok('C. nettoyage sans erreur', net.length === 0, net.join(' | '));
    if (AVANT) {
      let j = null, hh = null, lu = true;
      try { j = lire(F_JOUR); hh = lire(F_HIER); } catch (e) { lu = false; }
      ok('C. bilan : journaux relus', lu);
      ok('C. bilan : aucun journal laisse vide par le nettoyage', (AVANT.jour !== null || j === null || j.trim() !== '') && (AVANT.hier !== null || hh === null || hh.trim() !== ''));
      j = j || ''; hh = hh || '';
      ok('C. bilan : journaux sans aucune ligne d\'essai', lu && j.indexOf('zze2ech') < 0 && hh.indexOf('zze2ech') < 0);
      ok('C. bilan : debut des journaux intact', (AVANT.jour === null || j.startsWith(AVANT.jour.replace(/\n$/, ''))) && (AVANT.hier === null || hh.startsWith(AVANT.hier.replace(/\n$/, ''))));
      ok('C. bilan : rien en base (droits, parametres)', q('CHECKSUM TABLE t_role_privelege, t_parameters') === empreinte);
    }
    leverVerrous();
    const ko = res.filter((x) => !x.c).length;
    console.log('\n' + (res.length - ko) + '/' + res.length + ' verifications');
    process.exit(ko ? 1 : 0);
  }
})();
