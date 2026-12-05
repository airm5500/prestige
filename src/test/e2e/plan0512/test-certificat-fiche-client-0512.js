/* DEMANDE DU 04/12 (CAPITALE), POINT 5 : « fiche client : imprimer un certificat de prise de tension ou des
 * paramètres qu'on renseigne » (modèle Word « CERTIFICAT DE PRISE DE TENSION ARTÉRIELLE »).
 * Vrai chemin : Ordonnances > Fiche client, client choisi au clavier, mesures saisies par les tuiles (champ Date de la
 * saisie), puis « Certificat du » + « Fait à » + bouton « Imprimer le certificat ». L'impression du navigateur est
 * coupée (FicheClientVue.sansImpression) ; le document imprimé (dernierCertificat) est lu et comparé à la base.
 * Jeu varié sur quatre jours :
 *  J   : tension G 140/90 puis 130/85 (la dernière gagne), D 120/80, pouls 72, poids 80 puis 81, taille 175,
 *        température 37,2 : titre TENSION, deux bras, IMC 81 / 1,75² = 26,4 ;
 *  J-1 : tension G 150/95, pouls 88 : seul le bras gauche, rien du jour J ;
 *  J-2 : rien : refus expliqué, aucune impression ;
 *  J-3 : poids 70 seul : titre PARAMÈTRES, aucune tension.
 * Rapprochement : document imprimé = réponse du serveur = base (t_client_mesure, t_client, t_officine).
 * Bilan : imprimer n'écrit aucune mesure ; seule la préférence « Fait à » change, et elle est relue à la réouverture.
 * Ergonomie : 1 280 x 600, bloc certificat atteignable, sans débordement.
 * Tout est retiré : client ZZE2E-CERT, mesures, dossier, préférence remise.
 * Lancement seul : node src/test/e2e/plan0512/test-certificat-fiche-client-0512.js
 */
const { chromium } = require('playwright-core');
const ENV_E2E = require('../outils/poste');
const { execFileSync } = require('child_process');

const res = [];
function ok(n, c, d) { res.push({ n, c: !!c }); console.log((c ? 'PASS' : 'FAIL') + '  ' + n + (d ? '  [' + String(d).slice(0, 500) + ']' : '')); }
const BASE = ENV_E2E.BASE;
const q = (s) => execFileSync('mariadb', [...ENV_E2E.MARIADB, '--default-character-set=utf8mb4', '--raw', BASE, '-sN', '-e', s], { encoding: 'utf8' }).replace(/\r/g, '').trim();
const NOM = 'ZZE2E-CERT';
const CLE = 'certificat-mesures';
const VILLE = 'Yamoussoukro';

const jour = (k) => { const d = new Date(); d.setDate(d.getDate() - k); return d; };
const fr = (d) => String(d.getDate()).padStart(2, '0') + '/' + String(d.getMonth() + 1).padStart(2, '0') + '/' + d.getFullYear();
const iso = (d) => d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0');
const MOIS = ['janvier', 'février', 'mars', 'avril', 'mai', 'juin', 'juillet', 'août', 'septembre', 'octobre', 'novembre', 'décembre'];
const nombre = (v, d) => Number(v).toFixed(d).replace('.', ',');

(async () => {
  const U = q("SELECT lg_USER_ID FROM t_user WHERE str_LOGIN='" + ENV_E2E.LOGIN + "'");
  const prefAvant = q("SELECT IFNULL((SELECT txt_VALEUR FROM t_preference_utilisateur WHERE lg_USER_ID='" + U + "' AND str_CLE='" + CLE + "'), '#AUCUNE#')");
  q("DELETE FROM t_preference_utilisateur WHERE lg_USER_ID='" + U + "' AND str_CLE='" + CLE + "'");
  const b = await ENV_E2E.lancer(chromium);
  const p = await b.newPage({ viewport: { width: 1600, height: 1000 } });
  const err = []; p.on('pageerror', (e) => err.push(String(e.message)));
  let clientId = null;
  const V = 'ordonnanceclient #vueFicheClient';
  const idDe = (sel) => p.evaluate((s) => { const c = Ext.ComponentQuery.query(s)[0]; return c ? c.getId() : null; }, sel);
  const clic = async (sel, t) => { await p.click('#' + (await idDe(sel))); await p.waitForTimeout(t || 900); };
  const saisir = async (sel, texte) => { await p.click('#' + (await idDe(sel)) + '-inputEl', { clickCount: 3 }); await p.keyboard.type(String(texte)); };
  const choisir = async (libelle) => { await p.evaluate((l) => { const b = [...document.querySelectorAll('.fc-tuile')].find((x) => x.querySelector('.fc-tuile-libelle').textContent === l); b.id = 'tuile-choisie'; }, libelle); await p.click('#tuile-choisie'); await p.waitForTimeout(700); await p.evaluate(() => { const t = document.getElementById('tuile-choisie'); if (t) { t.removeAttribute('id'); } }); };
  const valeur = async (libelle, v) => { await choisir(libelle); await saisir(V + ' #fcValeur', v); await p.keyboard.press('Enter'); await p.waitForTimeout(1300); };
  const tensionBras = async (cote, sys, dia) => { await choisir('Tension artérielle'); await saisir(V + ' #fc' + cote + 'Sys', sys); await saisir(V + ' #fc' + cote + 'Dia', dia); await p.keyboard.press('Enter'); await p.waitForTimeout(1500); };
  const dateSaisie = async (d) => { await saisir(V + ' #fcDate', fr(d)); await p.keyboard.press('Tab'); await p.waitForTimeout(200); };
  const nbMesures = () => q("SELECT COUNT(*) FROM t_client_mesure WHERE lg_CLIENT_ID='" + clientId + "'");

  async function ouvrir() {
    await p.goto((process.env.BASE || 'http://localhost:8080/prestige') + '/security/index.jsp?content=panelInfos.jsp&lng=fr', { waitUntil: 'domcontentloaded' });
    /* deja connecte : la page de connexion renvoie d'elle-meme vers l'application */
    const connecte = await p.waitForURL('**/general/**', { timeout: 8000 }).then(() => true, () => false);
    if (!connecte) {
      await p.fill('#str_login', ENV_E2E.LOGIN); await p.fill('#str_password', 'e2etest'); await p.click('#login');
      await p.waitForURL('**/general/**', { timeout: 60000 });
    }
    await p.waitForFunction(() => window.Ext && window.testextjs && testextjs.app, null, { timeout: 120000 });
    await p.waitForTimeout(1500);
    await p.evaluate(() => testextjs.app.getController('App').onRedirectTo('ordonnanceclient', {}));
    await p.waitForFunction(() => Ext.ComponentQuery.query('ordonnanceclient #onglets').length > 0, null, { timeout: 30000 });
    await p.waitForTimeout(1500);
    await p.evaluate(() => { const t = Ext.ComponentQuery.query('ordonnanceclient #onglets')[0]; t.setActiveTab(t.down('#vueFicheClient')); });
    await p.waitForTimeout(1000);
    await saisir(V + ' #fcClient', NOM);
    await p.waitForFunction((id) => { const c = Ext.ComponentQuery.query('ordonnanceclient #vueFicheClient #fcClient')[0]; return c.isExpanded && c.getStore().findExact('lgCLIENTID', id) >= 0; }, clientId, { timeout: 15000 });
    await p.keyboard.press('ArrowDown'); await p.keyboard.press('Enter');
    await p.waitForFunction(() => { const v = Ext.ComponentQuery.query('ordonnanceclient #vueFicheClient')[0]; return v.down('#fcCorps').isVisible() && /ZZE2E-CERT/.test(v.down('#fcIdentite').getEl().dom.textContent); }, null, { timeout: 15000 });
    await p.waitForTimeout(800);
    await p.evaluate(() => { testextjs.view.serviceclient.ordonnance.FicheClientVue.sansImpression = true; });
  }

  /* Imprime le certificat du jour d : réponse du serveur, document imprimé (sections data-cert) et message. */
  async function imprimer(d, ville) {
    await saisir(V + ' #fcCertifDate', fr(d)); await p.keyboard.press('Tab');
    if (ville !== undefined) { await saisir(V + ' #fcCertifVille', ville); }
    await p.evaluate(() => { Ext.ComponentQuery.query('ordonnanceclient #vueFicheClient')[0].dernierCertificat = null; });
    const rep = p.waitForResponse((x) => /\/certificat\?/.test(x.url()), { timeout: 30000 });
    const t0 = Date.now();
    await clic(V + ' button[itemId=fcCertifImprimer]', 100);
    const j = await (await rep).json();
    await p.waitForTimeout(700);
    const ms = Date.now() - t0;
    const doc = await p.evaluate(() => {
      const v = Ext.ComponentQuery.query('ordonnanceclient #vueFicheClient')[0];
      const msg = v.down('#fcMessage').getEl().dom.textContent;
      if (!v.dernierCertificat) { return { msg, html: null }; }
      const d = new DOMParser().parseFromString(v.dernierCertificat, 'text/html');
      const t = (k) => { const e = d.querySelector('[data-cert="' + k + '"]'); return e ? e.textContent.replace(/\s+/g, ' ').trim() : null; };
      const paires = (k) => [...d.querySelectorAll('[data-cert="' + k + '"] tr')].map((r) => [...r.querySelectorAll('td')].map((c) => c.textContent.trim()).join(' '));
      const bras = [...d.querySelectorAll('[data-cert="tension"] .bras')].map((x) => [x.querySelector('.bt').textContent.trim()].concat([...x.querySelectorAll('tr')].map((r) => [...r.querySelectorAll('td')].map((c) => c.textContent.trim()).join(' '))).join(' '));
      const cadre = document.getElementById('fcCadreCertificat');
      return { msg, html: v.dernierCertificat.length, officine: t('officine'), date: t('date'), titre: t('titre'), identite: paires('identite'),
        tension: t('tension'), bras, parametres: paires('parametres'), cadre: !!(cadre && cadre.contentWindow.document.querySelector('[data-cert="titre"]')) };
    });
    return { j, doc, ms };
  }

  /* Valeur attendue d'un parametre le jour d : derniere mesure du jour en base (rapprochement). */
  const derniere = (code, d, cote) => q("SELECT CONCAT_WS('|', m.dbl_VALEUR, m.dbl_VALEUR2) FROM t_client_mesure m JOIN t_parametre_clinique p ON p.lg_PARAMETRE_ID=m.lg_PARAMETRE_ID"
    + " WHERE m.lg_CLIENT_ID='" + clientId + "' AND p.str_CODE='" + code + "' AND DATE(m.dt_MESURE)='" + iso(d) + "'" + (cote ? " AND m.str_COTE='" + cote + "'" : '')
    + " ORDER BY m.dt_MESURE DESC, m.dt_CREATED DESC LIMIT 1");
  const ta = (code, d, cote) => { const x = derniere(code, d, cote); if (!x) { return null; } const [s, di] = x.split('|'); return nombre(s, 0) + '/' + nombre(di, 0) + ' mmHg'; };

  try {
    /* Client de test, nee le 10/05/1980, sexe F (pose sur le client d'essai seul). */
    await p.goto((process.env.BASE || 'http://localhost:8080/prestige') + '/security/index.jsp?content=panelInfos.jsp&lng=fr', { waitUntil: 'domcontentloaded' });
    await p.fill('#str_login', ENV_E2E.LOGIN); await p.fill('#str_password', 'e2etest'); await p.click('#login');
    await p.waitForURL('**/general/**', { timeout: 60000 });
    await p.waitForFunction(() => window.Ext && window.testextjs && testextjs.app, null, { timeout: 120000 });
    const cree = await p.evaluate(async (n) => JSON.parse(await (await fetch('../api/v1/client/add/lambda', { method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ strFIRSTNAME: n, strLASTNAME: 'AWA MARIE', strADRESSE: '0707123456', lgTYPECLIENTID: '6', consentSms: 'true', dtNAISSANCE: '1980-05-10' }) })).text()), NOM);
    clientId = cree.data.lgCLIENTID;
    q("UPDATE t_client SET str_SEXE='F' WHERE lg_CLIENT_ID='" + clientId + "' AND str_FIRST_NAME='" + NOM + "'");
    await ouvrir();

    /* ------------------------------------------------ saisie des mesures par l'écran */
    const J = jour(0), J1 = jour(1), J2 = jour(2), J3 = jour(3);
    await dateSaisie(J3); await valeur('Poids', '70');
    await dateSaisie(J1); await tensionBras('G', 150, 95); await valeur('Fréquence cardiaque', '88');
    await dateSaisie(J); await tensionBras('G', 140, 90); await tensionBras('G', 130, 85); await tensionBras('D', 120, 80);
    await valeur('Fréquence cardiaque', '72'); await valeur('Poids', '80'); await valeur('Poids', '81'); await valeur('Taille', '175'); await valeur('Température', '37,2');
    const parJour = q("SELECT GROUP_CONCAT(CONCAT(DATE(dt_MESURE), ':', n) ORDER BY 1) FROM (SELECT dt_MESURE, COUNT(*) n FROM t_client_mesure WHERE lg_CLIENT_ID='" + clientId + "' GROUP BY DATE(dt_MESURE)) x");
    ok('Mesures saisies par l\'écran sur trois jours (J-3 : 1, J-1 : 2, J : 8)', parJour === iso(J3) + ':1,' + iso(J1) + ':2,' + iso(J) + ':8', parJour);

    /* ------------------------------------------------ ergonomie */
    ok('Bloc certificat : « Certificat du » (date du jour), « Fait à », « Imprimer le certificat »', await p.evaluate(() => {
      const v = Ext.ComponentQuery.query('ordonnanceclient #vueFicheClient')[0];
      return v.down('#fcCertificat').isVisible() && Ext.Date.format(v.down('#fcCertifDate').getValue(), 'Y-m-d') === Ext.Date.format(new Date(), 'Y-m-d')
        && v.down('#fcCertifImprimer').getText() === 'Imprimer le certificat' && v.down('#fcCertifDate').maxValue !== null; }));

    /* ------------------------------------------------ J : tension deux bras + paramètres */
    const avant = nbMesures();
    const a = await imprimer(J, VILLE);
    const off = q("SELECT o.str_NOM_COMPLET FROM t_officine o LIMIT 1");
    const attenduJ = {
      titre: 'CERTIFICAT DE PRISE DE TENSION ARTÉRIELLE',
      droite: ta('TENSION', J, 'D'), gauche: ta('TENSION', J, 'G'), pouls: nombre(derniere('FREQ_CARDIAQUE', J), 0) + ' bts/mn',
      poids: nombre(derniere('POIDS', J), 1), taille: nombre(derniere('TAILLE', J), 0), temp: nombre(derniere('TEMPERATURE', J), 1)
    };
    ok('J : impression lancée (document dans le cadre d\'impression), sous 3 s', a.doc.html && a.doc.cadre && a.ms < 3000, a.ms + ' ms');
    ok('J : titre « CERTIFICAT DE PRISE DE TENSION ARTÉRIELLE » (écran = réponse)', a.doc.titre === attenduJ.titre && a.j.titre === attenduJ.titre, a.doc.titre);
    ok('J : officine = base', a.doc.officine === off && a.j.officine === off, a.doc.officine + ' / ' + off);
    ok('J : « Yamoussoukro, le <jour> <mois> <année> »', a.doc.date === VILLE + ', le ' + J.getDate() + ' ' + MOIS[J.getMonth()] + ' ' + J.getFullYear(), a.doc.date);
    const age = new Date().getFullYear() - 1980 - ((new Date().getMonth() < 4 || (new Date().getMonth() === 4 && new Date().getDate() < 10)) ? 1 : 0);
    const ident = q("SELECT CONCAT_WS('|', str_FIRST_NAME, str_LAST_NAME, str_SEXE) FROM t_client WHERE lg_CLIENT_ID='" + clientId + "'").split('|');
    ok('J : identité = base (nom, prénoms, âge, sexe)', a.doc.identite.join('|') === 'NOM : ' + ident[0] + '|PRÉNOMS : ' + ident[1] + '|ÂGE : ' + age + ' ans|SEXE : Féminin', a.doc.identite.join(' | '));
    ok('J : bras droit = dernière mesure D du jour en base (120/80), pouls 72', a.doc.bras[0] === 'BRAS DROIT T.A. : ' + attenduJ.droite + ' Pouls : ' + attenduJ.pouls && attenduJ.droite === '120/80 mmHg', a.doc.bras[0]);
    ok('J : bras gauche = DERNIÈRE mesure G du jour (130/85, pas 140/90)', a.doc.bras[1] === 'BRAS GAUCHE T.A. : ' + attenduJ.gauche + ' Pouls : ' + attenduJ.pouls && attenduJ.gauche === '130/85 mmHg', a.doc.bras[1]);
    ok('J : réponse du serveur = document (tension, pouls)', a.j.tensionDroite === attenduJ.droite && a.j.tensionGauche === attenduJ.gauche && a.j.pouls === attenduJ.pouls && a.j.tensionSansBras === null, JSON.stringify([a.j.tensionDroite, a.j.tensionGauche, a.j.pouls]));
    const imc = nombre(81 / (1.75 * 1.75), 1);
    const attenduP = ['POIDS : ' + attenduJ.poids + ' kg', 'TAILLE : ' + attenduJ.taille + ' cm', 'TEMPÉRATURE : ' + attenduJ.temp + ' °C', 'IMC : ' + imc + ' kg/m²'];
    ok('J : paramètres dans l\'ordre, dernière valeur (poids 81, pas 80), IMC 26,4 ; ni tension ni pouls répétés', a.doc.parametres.join('|') === attenduP.join('|') && imc === '26,4' && attenduJ.poids === '81,0', a.doc.parametres.join(' | '));
    ok('J : réponse du serveur = document (paramètres)', a.j.lignes.map((l) => l.libelle.toUpperCase() + ' : ' + l.texte).join('|') === a.doc.parametres.join('|'));
    ok('J : aucune mesure d\'un autre jour (ni 150/95, ni 88, ni 70)', !/150\/95|88 bts|70,0/.test(a.doc.tension + a.doc.parametres.join(' ')));

    /* ------------------------------------------------ J-1 : bras gauche seul */
    const b1 = await imprimer(J1);
    ok('J-1 : tension, bras gauche 150/95 et pouls 88 = base ; bras droit « — »', b1.doc.titre === attenduJ.titre && b1.doc.bras[1] === 'BRAS GAUCHE T.A. : ' + ta('TENSION', J1, 'G') + ' Pouls : 88 bts/mn'
      && b1.doc.bras[0] === 'BRAS DROIT T.A. : — Pouls : 88 bts/mn' && ta('TENSION', J1, 'G') === '150/95 mmHg', b1.doc.bras.join(' / '));
    ok('J-1 : aucun paramètre du jour J', b1.doc.parametres.length === 0, b1.doc.parametres.join('|'));
    ok('J-1 : « Fait à » gardé dans le champ', b1.doc.date === VILLE + ', le ' + J1.getDate() + ' ' + MOIS[J1.getMonth()] + ' ' + J1.getFullYear(), b1.doc.date);

    /* ------------------------------------------------ J-2 : rien */
    const c2 = await imprimer(J2);
    ok('J-2 sans mesure : rien d\'imprimé, refus expliqué', c2.doc.html === null && c2.j.vide === true && /Aucune mesure enregistrée le/.test(c2.doc.msg), c2.doc.msg);

    /* ------------------------------------------------ J-3 : paramètres seuls */
    const d3 = await imprimer(J3);
    ok('J-3 : poids seul : titre « CERTIFICAT DE PRISE DE PARAMÈTRES », aucune tension', d3.doc.titre === 'CERTIFICAT DE PRISE DE PARAMÈTRES' && d3.doc.tension === ''
      && d3.doc.parametres.join('|') === 'POIDS : ' + nombre(derniere('POIDS', J3), 1) + ' kg', d3.doc.titre + ' / ' + d3.doc.parametres.join('|'));

    /* ------------------------------------------------ bilan */
    ok('Bilan : imprimer n\'écrit aucune mesure', nbMesures() === avant, avant + ' / ' + nbMesures());
    const pref = q("SELECT txt_VALEUR FROM t_preference_utilisateur WHERE lg_USER_ID='" + U + "' AND str_CLE='" + CLE + "'");
    ok('Bilan : préférence « Fait à » enregistrée = ' + VILLE, JSON.parse(pref || '{}').ville === VILLE, pref);

    /* Réouverture à 1 280 x 600 : la ville est relue, le bloc reste atteignable. */
    await p.setViewportSize({ width: 1280, height: 600 });
    await ouvrir();
    await p.waitForTimeout(800);
    ok('Réouverture : « Fait à » relu de la préférence', (await p.evaluate(() => Ext.ComponentQuery.query('ordonnanceclient #vueFicheClient #fcCertifVille')[0].getValue())) === VILLE);
    const ergo = await p.evaluate(() => {
      const v = Ext.ComponentQuery.query('ordonnanceclient #vueFicheClient')[0];
      const btn = v.down('#fcCertifImprimer').getEl().dom; btn.scrollIntoView({ block: 'center' });
      const r = btn.getBoundingClientRect(); const bloc = v.down('#fcCertificat').getEl().dom;
      const conteneur = v.down('#fcCertificat').up('panel').getEl().dom.getBoundingClientRect(); const rb = bloc.getBoundingClientRect();
      return { visible: r.top >= 0 && r.bottom <= window.innerHeight && r.right <= window.innerWidth, dedans: rb.right <= conteneur.right + 1, deborde: document.documentElement.scrollWidth > window.innerWidth };
    });
    ok('1 280 x 600 : bouton atteignable, bloc dans sa carte, pas de défilement horizontal', ergo.visible && ergo.dedans && !ergo.deborde, JSON.stringify(ergo));
    const e = await imprimer(J);
    ok('1 280 x 600 : le certificat s\'imprime au clic', e.doc.titre === attenduJ.titre);
    ok('Aucune erreur JavaScript', err.length === 0, err.join(' | '));
  } catch (x) {
    ok('Déroulé sans exception', false, x && x.stack);
  } finally {
    await b.close();
    q("DELETE FROM t_preference_utilisateur WHERE lg_USER_ID='" + U + "' AND str_CLE='" + CLE + "'");
    if (prefAvant !== '#AUCUNE#') {
      q("INSERT INTO t_preference_utilisateur (lg_USER_ID, str_CLE, txt_VALEUR) VALUES ('" + U + "', '" + CLE + "', '" + prefAvant.replace(/'/g, "''") + "')");
    }
    const ids = q("SELECT GROUP_CONCAT(CONCAT(\"'\", lg_CLIENT_ID, \"'\")) FROM t_client WHERE str_FIRST_NAME='" + NOM + "'");
    if (ids && ids !== 'NULL') {
      q('DELETE FROM t_client_mesure WHERE lg_CLIENT_ID IN (' + ids + ')');
      q('DELETE FROM t_client_terrain WHERE lg_CLIENT_ID IN (' + ids + ')');
      q('DELETE FROM t_client_dossier WHERE lg_CLIENT_ID IN (' + ids + ')');
      q('DELETE FROM t_compte_client WHERE lg_CLIENT_ID IN (' + ids + ')');
      q('DELETE FROM t_client WHERE lg_CLIENT_ID IN (' + ids + ')');
    }
    ok('Remise en état : client, mesures et préférence d\'essai retirés', q("SELECT COUNT(*) FROM t_client WHERE str_FIRST_NAME='" + NOM + "'") === '0'
      && q("SELECT IFNULL((SELECT txt_VALEUR FROM t_preference_utilisateur WHERE lg_USER_ID='" + U + "' AND str_CLE='" + CLE + "'), '#AUCUNE#')") === prefAvant);
    const kos = res.filter((r) => !r.c);
    console.log('\n' + res.filter((r) => r.c).length + '/' + res.length + ' OK');
    process.exit(kos.length ? 1 : 0);
  }
})();
