/* PLAN DU 08/12, POINT 2 : ESPACE PRODUIT, FILTRE PAR LABORATOIRE OU PAR GAMME.
 *
 * Besoin validé : interrupteur [Laboratoire | Gamme] et un seul sélecteur ; le laboratoire (ou la gamme) seul suffit ;
 * texte et laboratoire se combinent ; aucune colonne en plus ; rappel « 312 produits du laboratoire X, 50 premiers
 * affichés » (vrai total) ; lien « Voir tous les produits du laboratoire X » quand le texte correspond à un laboratoire.
 *
 * Par la page réelle, SANS connexion (page libre de l'écran de connexion) :
 *  - rapprochement : liste des laboratoires / gammes (nom, nombre de produits) = base ; produits affichés (CIP, nom,
 *    prix, rayon, réserve, total) = base ligne par ligne ; rappel et total de l'API = vrai compte en base ;
 *  - cas variés : laboratoire de 60 produits (liste tronquée à 50), de 3 produits, sans produit, laboratoire désactivé
 *    (jamais proposé), gamme de 4 produits dont 2 aussi dans un laboratoire, texte + laboratoire, texte seul de plus de
 *    50 produits, suggestion en mode laboratoire et en mode gamme, « Effacer », changement d'interrupteur ;
 *  - ergonomie (1280 × 600, 1366 × 768) : sélecteur visible sous la recherche, liste déroulante dans l'écran, tableau
 *    sans débordement, aucune colonne ajoutée ;
 *  - accès : la liste des groupes répond sans session et ne sert qu'un nom et un nombre ;
 *  - bilan : seuls les laboratoires et gammes marqués ZZE2E sont créés puis retirés, les produits rendus tels quels.
 * Données : laboratoires et gammes marqués ZZE2E et rattachement aux produits par SQL (la fiche article est une JSP et la
 * route de création des laboratoires n'enregistre rien sur cette version), sur des produits sans laboratoire ni gamme,
 * remis à vide à la fin.
 */
const { chromium } = require('playwright-core');
const ENV_E2E = require('../outils/poste');
const { execFileSync } = require('child_process');

const res = [];
function ok(n, c, d) { res.push({ n, c: !!c }); console.log((c ? 'PASS' : 'FAIL') + '  ' + n + (d !== undefined ? '  [' + String(d).slice(0, 400) + ']' : '')); }
const q = (s) => execFileSync('mariadb', [...ENV_E2E.MARIADB, '--default-character-set=utf8mb4', ENV_E2E.BASE, '-sN', '-e', s], { encoding: 'utf8', maxBuffer: 1 << 26 }).replace(/\r/g, '').trim();
const lignesSql = (s) => q(s).split('\n').filter(Boolean);
const URL0 = process.env.BASE || 'http://localhost:8080/prestige';
const M = 'ZZE2E P2 ';
const LABOS = { alpha: M + 'LABO ALPHA', beta: M + 'LABO BETA', vide: M + 'LABO VIDE', eteint: M + 'LABO ETEINT' };
const GAMME = M + 'GAMME SOLEIL';
const DEPUIS = " FROM t_famille f JOIN t_famille_stock s ON s.lg_FAMILLE_ID = f.lg_FAMILLE_ID AND s.str_STATUT = 'enable'"
  + " LEFT JOIN t_zone_geographique z ON z.lg_ZONE_GEO_ID = f.lg_ZONE_GEO_ID"
  + " LEFT JOIN t_type_stock_famille r ON r.lg_FAMILLE_ID = f.lg_FAMILLE_ID AND r.lg_TYPE_STOCK_ID = '2' AND r.lg_EMPLACEMENT_ID = s.lg_EMPLACEMENT_ID"
  + " WHERE f.str_STATUT = 'enable'";
/* oracle independant : produits d'un filtre, ordre du nom, 50 premiers ; et le vrai total */
const produitsSql = (filtre) => lignesSql("SELECT CONCAT_WS('|', f.int_CIP, f.str_NAME, IFNULL(z.str_LIBELLEE, ''), f.int_PRICE, s.int_NUMBER_AVAILABLE, COALESCE(r.int_NUMBER, 0), s.int_NUMBER_AVAILABLE + COALESCE(r.int_NUMBER, 0))"
  + DEPUIS + ' AND ' + filtre + ' ORDER BY f.str_NAME LIMIT 50');
const totalSql = (filtre) => +q('SELECT COUNT(*)' + DEPUIS + ' AND ' + filtre);
const sansEspaces = (t) => String(t).replace(/[\s  ]+/g, '');
const lireTableau = (p) => p.evaluate(() => [...document.querySelectorAll('#ep-corps tr')].filter((tr) => !tr.querySelector('.ep-vide'))
  .map((tr) => [...tr.children].slice(0, 7).map((td) => td.textContent.trim())));
const versLigne = (t) => [t[0], t[1], t[2], sansEspaces(t[3]), sansEspaces(t[4]), sansEspaces(t[5]), sansEspaces(t[6])].join('|');

(async () => {
  const b = await ENV_E2E.lancer(chromium);
  const err = [];
  const ids = { labos: {}, gamme: null }, rattaches = [];
  const avantLabos = q('SELECT COUNT(*) FROM laboratoire'), avantGammes = q('SELECT COUNT(*) FROM gamme_produit');
  const empreinteProduits = () => q("SELECT CONCAT_WS('|', COUNT(*), SUM(laboratoire_id IS NOT NULL), SUM(gamme_id IS NOT NULL), MD5(GROUP_CONCAT(lg_FAMILLE_ID, IFNULL(laboratoire_id, ''), IFNULL(gamme_id, '') ORDER BY lg_FAMILLE_ID))) FROM t_famille");
  const empreinteAvant = empreinteProduits();
  /* le declencheur de t_famille ecrit une ligne d'historique a chaque mise a jour : retiree a la fin (produits du test) */
  const debut = q('SELECT NOW()');
  const historique = () => q('SELECT COUNT(*) FROM t_famille_history');
  const historiqueAvant = historique();
  try {
    /* ------------------------------------------------ preparation (SQL : la route de creation des laboratoires repond
       « succes » sans rien enregistrer sur cette version, defaut preexistant signale a part) */
    for (const k of Object.keys(LABOS)) {
      q(`INSERT INTO laboratoire (id, libelle, status, created_at, modified_at) VALUES (UUID(), '${LABOS[k]}', 'ENABLE', NOW(), NOW())`);
      ids.labos[k] = q(`SELECT id FROM laboratoire WHERE libelle = '${LABOS[k]}'`);
    }
    q(`INSERT INTO gamme_produit (id, code, libelle, status, created_at, modified_at) VALUES (UUID(), 'ZZE2EP2SOL', '${GAMME}', 'enable', NOW(), NOW())`);
    ids.gamme = q(`SELECT id FROM gamme_produit WHERE libelle = '${GAMME}'`);
    q(`UPDATE laboratoire SET status = 'DESABLE' WHERE id = '${ids.labos.eteint}'`);
    ok('Préparation : 4 laboratoires et 1 gamme créés (marque ZZE2E)', Object.values(ids.labos).every(Boolean) && !!ids.gamme, JSON.stringify(ids));
    /* 70 produits (un seul stock actif, sans laboratoire ni gamme) : 60 pour ALPHA, 3 pour BETA, 4 pour la gamme dont 2 d'ALPHA, 1 pour le labo eteint */
    const libres = lignesSql("SELECT f.lg_FAMILLE_ID FROM t_famille f WHERE f.str_STATUT = 'enable' AND f.laboratoire_id IS NULL AND f.gamme_id IS NULL"
      + " AND (SELECT COUNT(*) FROM t_famille_stock s WHERE s.lg_FAMILLE_ID = f.lg_FAMILLE_ID AND s.str_STATUT = 'enable') = 1 ORDER BY RAND(20261208) LIMIT 66");
    const affecter = (col, val, liste) => { if (liste.length) { q(`UPDATE t_famille SET ${col} = '${val}' WHERE lg_FAMILLE_ID IN ('${liste.join("','")}') AND ${col} IS NULL`); } };
    liste: {
      const alpha = libres.slice(0, 60), beta = libres.slice(60, 63), soleil = [libres[0], libres[1], libres[63], libres[64]], eteint = [libres[65]];
      affecter('laboratoire_id', ids.labos.alpha, alpha); affecter('laboratoire_id', ids.labos.beta, beta);
      affecter('gamme_id', ids.gamme, soleil); affecter('laboratoire_id', ids.labos.eteint, eteint);
      rattaches.push(...libres);
    }
    ok('Préparation : 66 produits rattachés (60 ALPHA, 3 BETA, 4 SOLEIL dont 2 ALPHA, 1 au labo désactivé)', libres.length === 66
      && totalSql(`f.laboratoire_id = '${ids.labos.alpha}'`) === 60 && totalSql(`f.gamme_id = '${ids.gamme}'`) === 4, libres.length);

    /* ------------------------------------------------ la page, sans connexion */
    const ctx = await b.newContext({ viewport: { width: 1280, height: 600 } });
    const p = await ctx.newPage();
    p.on('pageerror', (e) => err.push(e.message));
    const reponses = [];
    p.on('response', async (r) => { if (/espace-produit\/(recherche|groupes)/.test(r.url())) { try { reponses.push({ url: r.url(), o: await r.json() }); } catch (e) { /* ignore */ } } });
    await p.goto(URL0 + '/security/espace-produit.html', { waitUntil: 'domcontentloaded' });
    await p.waitForSelector('#ep-groupe');
    const derniere = (motif) => reponses.filter((x) => motif.test(x.url)).pop();
    const attendreTableau = async (n) => p.waitForFunction((k) => { const t = [...document.querySelectorAll('#ep-corps tr')]; return k === 0 ? !!document.querySelector('#ep-corps .ep-vide') : t.length === k && !document.querySelector('#ep-corps .ep-vide'); }, n, { timeout: 20000 })
      .catch(async (e) => { throw new Error(n + ' lignes attendues ; écran : ' + await p.evaluate(() => document.querySelectorAll('#ep-corps tr').length + ' ' + document.getElementById('ep-total').textContent + ' ' + (document.querySelector('#ep-corps .ep-vide') || {}).textContent)); });
    const ouvrirListe = async (texte) => {
      await p.click('#ep-groupe');
      if (texte !== undefined) { await p.fill('#ep-groupe', texte); }
      await p.waitForFunction(() => document.getElementById('ep-groupe-liste').style.display === 'block', null, { timeout: 15000 });
      await p.waitForTimeout(500);
      return p.evaluate(() => [...document.querySelectorAll('#ep-groupe-liste div[data-id]')].map((d) => [d.getAttribute('data-nom'), +d.querySelector('span').textContent.replace(/\D/g, '')]));
    };
    const groupesSql = (table, col, texte) => lignesSql(`SELECT CONCAT(g.libelle, '|', (SELECT COUNT(*)${DEPUIS} AND f.${col} = g.id)) FROM ${table} g WHERE UPPER(g.status) = 'ENABLE' AND g.libelle LIKE '%${texte}%' ORDER BY g.libelle LIMIT 40`).map((l) => { const [n, c] = l.split('|'); return [n, +c]; });

    const dessous = await p.evaluate(() => document.querySelector('.ep-groupe').getBoundingClientRect().top > document.getElementById('ep-q').getBoundingClientRect().bottom);
    const interrupteur = await p.evaluate(() => [...document.querySelectorAll('#ep-type button')].map((x) => x.textContent + (x.className === 'ep-on' ? '*' : '')).join(','));
    ok('Interrupteur [Laboratoire | Gamme] sous la recherche, « Laboratoire » par défaut', dessous && interrupteur === 'Laboratoire*,Gamme', interrupteur);
    const colonnes = await p.evaluate(() => [...document.querySelectorAll('thead th')].map((t) => t.textContent.trim()).join(','));
    ok('Aucune colonne ajoutée au tableau (8 colonnes, comme avant)', colonnes === 'CIP,Désignation,Emplacement,Prix vente,Stock rayon,Stock réserve,Stock total,📈', colonnes);

    /* 1. liste des laboratoires = base (nom, nombre de produits) ; le labo desactive n'y est pas */
    const listeLabos = await ouvrirListe(M + 'LABO');
    const attendusLabos = groupesSql('laboratoire', 'laboratoire_id', M + 'LABO');
    ok('Liste des laboratoires « ' + M + 'LABO » = base (nom et nombre de produits), labo désactivé absent', JSON.stringify(listeLabos) === JSON.stringify(attendusLabos)
      && listeLabos.length === 3 && !listeLabos.some((x) => x[0] === LABOS.eteint), JSON.stringify(listeLabos) + ' / ' + JSON.stringify(attendusLabos));
    const ergoListe = await p.evaluate(() => { const r = document.getElementById('ep-groupe-liste').getBoundingClientRect(); return r.bottom <= innerHeight && r.right <= innerWidth && r.height > 0; });
    ok('Ergonomie 1280 × 600 : liste déroulante entièrement dans l\'écran', ergoListe);

    /* 2. ALPHA seul : 50 premiers = base, rappel du vrai total (60) */
    await p.click(`#ep-groupe-liste div[data-nom="${LABOS.alpha}"]`);
    await attendreTableau(50);
    const filtreAlpha = `f.laboratoire_id = '${ids.labos.alpha}'`;
    const alphaEcran = (await lireTableau(p)).map(versLigne), alphaSql = produitsSql(filtreAlpha);
    ok('Laboratoire seul (sans texte) : 50 premiers produits = base, ligne par ligne (CIP, nom, emplacement, prix, rayon, réserve, total)', JSON.stringify(alphaEcran) === JSON.stringify(alphaSql),
      alphaEcran.findIndex((x, i) => x !== alphaSql[i]) + ' ' + alphaEcran.find((x, i) => x !== alphaSql[i]));
    const recapAlpha = await p.evaluate(() => document.getElementById('ep-total').textContent);
    const apiAlpha = derniere(/recherche/).o;
    ok('Rappel : « 60 produits du laboratoire ' + LABOS.alpha + ', 50 premiers affichés » ; API : total 60 = base', recapAlpha === '60 produits du laboratoire ' + LABOS.alpha + ', 50 premiers affichés'
      && apiAlpha.total === totalSql(filtreAlpha) && apiAlpha.total === 60 && apiAlpha.affiches === 50, recapAlpha + ' / ' + apiAlpha.total);

    /* 3. texte + laboratoire */
    const morceau = q(`SELECT SUBSTRING(TRIM(f.str_NAME), 1, 3)${DEPUIS} AND ${filtreAlpha} GROUP BY SUBSTRING(TRIM(f.str_NAME), 1, 3) ORDER BY COUNT(*) DESC, 1 LIMIT 1`);
    const filtreMixte = `${filtreAlpha} AND (f.int_CIP LIKE '%${morceau}%' OR f.str_NAME LIKE '%${morceau}%' OR f.int_EAN13 LIKE '%${morceau}%')`;
    const nMixte = totalSql(filtreMixte);
    await p.fill('#ep-q', morceau);
    await attendreTableau(Math.min(50, nMixte));
    const mixte = (await lireTableau(p)).map(versLigne);
    const recapMixte = await p.evaluate(() => document.getElementById('ep-total').textContent);
    ok('Texte « ' + morceau + ' » + laboratoire : produits = base (intersection), rappel avec le texte', nMixte >= 1 && nMixte < 60 && JSON.stringify(mixte) === JSON.stringify(produitsSql(filtreMixte))
      && recapMixte === nMixte + (nMixte > 1 ? ' produits' : ' produit') + ' du laboratoire ' + LABOS.alpha + ' contenant « ' + morceau + ' »', nMixte + ' ' + recapMixte);

    /* 3 bis. toutes les combinaisons texte / laboratoire / gamme : reponse 200 et vrai total = base */
    const combinaisons = [];
    for (const t of ['', morceau]) {
      for (const l of ['', ids.labos.alpha]) {
        for (const g of ['', ids.gamme]) {
          if (!t && !l && !g) { continue; }
          const filtre = ['1 = 1', t ? `(f.int_CIP LIKE '%${t}%' OR f.str_NAME LIKE '%${t}%' OR f.int_EAN13 LIKE '%${t}%')` : '', l ? `f.laboratoire_id = '${l}'` : '', g ? `f.gamme_id = '${g}'` : ''].filter(Boolean).join(' AND ');
          const r = await p.evaluate(async (u) => { const x = await fetch('../api/v1/espace-produit/recherche?' + u); return { s: x.status, o: await x.json() }; },
            'q=' + encodeURIComponent(t) + (l ? '&labo=' + l : '') + (g ? '&gamme=' + g : ''));
          combinaisons.push([!!t, !!l, !!g, r.s, r.o.total, totalSql(filtre)]);
        }
      }
    }
    ok('API : les 7 combinaisons texte / laboratoire / gamme répondent et leur total = base', combinaisons.every((c) => c[3] === 200 && c[4] === c[5]), JSON.stringify(combinaisons));

    /* 4. « Effacer » : retour a la recherche par texte seule */
    await p.click('#ep-groupe-effacer');
    const filtreTexte = `(f.int_CIP LIKE '%${morceau}%' OR f.str_NAME LIKE '%${morceau}%' OR f.int_EAN13 LIKE '%${morceau}%')`;
    const nTexte = totalSql(filtreTexte);
    await attendreTableau(Math.min(50, nTexte));
    const texteSeul = (await lireTableau(p)).map(versLigne);
    const recapTexte = await p.evaluate(() => document.getElementById('ep-total').textContent);
    ok('« Effacer » : recherche par texte seule = base ; vrai total rappelé (' + nTexte + ')', JSON.stringify(texteSeul) === JSON.stringify(produitsSql(filtreTexte))
      && recapTexte === nTexte + (nTexte > 1 ? ' produits' : ' produit') + (nTexte > 50 ? ', 50 premiers affichés : précisez la recherche' : '') && await p.inputValue('#ep-groupe') === '', recapTexte);

    /* 5. texte seul de plus de 50 produits : vrai total */
    const large = lignesSql(`SELECT x FROM (SELECT SUBSTRING(TRIM(f.str_NAME), 2, 2) x, COUNT(*) n${DEPUIS} GROUP BY 1 HAVING n > 60 ORDER BY n DESC LIMIT 1) y`)[0];
    if (large) {
      await p.fill('#ep-q', large);
      const fl = `(f.int_CIP LIKE '%${large}%' OR f.str_NAME LIKE '%${large}%' OR f.int_EAN13 LIKE '%${large}%')`;
      const nl = totalSql(fl);
      await p.waitForFunction((t) => document.getElementById('ep-total').textContent.indexOf(t + ' produits') === 0, nl, { timeout: 20000 }).catch(() => {});
      const rl = await p.evaluate(() => document.getElementById('ep-total').textContent);
      ok('Texte « ' + large + ' » (plus de 50 produits) : « ' + nl + ' produits, 50 premiers affichés : précisez la recherche »', rl === nl + ' produits, 50 premiers affichés : précisez la recherche', rl);
    }

    /* 6. suggestion : le texte correspond a un laboratoire */
    await p.fill('#ep-q', M + 'LABO BE');
    await p.waitForFunction(() => document.querySelector('#ep-suggestion a'), null, { timeout: 20000 });
    const sugg = await p.evaluate(() => document.querySelector('#ep-suggestion a').textContent);
    ok('Texte = nom d\'un laboratoire : lien « Voir tous les produits du laboratoire ' + LABOS.beta + ' (3) »', sugg === 'Voir tous les produits du laboratoire ' + LABOS.beta + ' (3)', sugg);
    await p.click('#ep-suggestion a');
    await attendreTableau(3);
    const beta = (await lireTableau(p)).map(versLigne);
    ok('Clic sur le lien : laboratoire choisi, texte vidé, ses 3 produits = base', JSON.stringify(beta) === JSON.stringify(produitsSql(`f.laboratoire_id = '${ids.labos.beta}'`))
      && await p.inputValue('#ep-q') === '' && await p.inputValue('#ep-groupe') === LABOS.beta && !(await p.evaluate(() => document.querySelector('#ep-suggestion a'))), beta.length);
    /* pas de suggestion de gamme en mode laboratoire */
    await p.click('#ep-groupe-effacer');
    await p.fill('#ep-q', M + 'GAMME SOL');
    await p.waitForTimeout(1500);
    ok('Mode laboratoire : un nom de gamme ne propose rien', !(await p.evaluate(() => document.querySelector('#ep-suggestion a'))));

    /* 7. interrupteur « Gamme » : suggestion, liste, choix */
    await p.click('#ep-type button[data-type="gamme"]');
    await p.waitForFunction(() => document.querySelector('#ep-suggestion a'), null, { timeout: 20000 });
    const suggG = await p.evaluate(() => document.querySelector('#ep-suggestion a').textContent);
    ok('Mode gamme : lien « Voir tous les produits de la gamme ' + GAMME + ' (4) »', suggG === 'Voir tous les produits de la gamme ' + GAMME + ' (4)', suggG);
    await p.fill('#ep-q', '');
    const listeG = await ouvrirListe(M + 'GAMME');
    ok('Liste des gammes = base, texte d\'aide de la gamme', JSON.stringify(listeG) === JSON.stringify(groupesSql('gamme_produit', 'gamme_id', M + 'GAMME'))
      && /gamme/.test(await p.getAttribute('#ep-groupe', 'placeholder')), JSON.stringify(listeG));
    await p.click(`#ep-groupe-liste div[data-nom="${GAMME}"]`);
    await attendreTableau(4);
    const soleil = (await lireTableau(p)).map(versLigne);
    const recapG = await p.evaluate(() => document.getElementById('ep-total').textContent);
    ok('Gamme seule : ses 4 produits = base (dont 2 du laboratoire ALPHA), rappel « 4 produits de la gamme ' + GAMME + ' »', JSON.stringify(soleil) === JSON.stringify(produitsSql(`f.gamme_id = '${ids.gamme}'`))
      && recapG === '4 produits de la gamme ' + GAMME, recapG);
    /* changer d'interrupteur retire le filtre */
    await p.click('#ep-type button[data-type="labo"]');
    await p.waitForTimeout(800);
    ok('Retour à « Laboratoire » : la gamme choisie est retirée', await p.inputValue('#ep-groupe') === '' && /laboratoire/.test(await p.getAttribute('#ep-groupe', 'placeholder')));

    /* 8. laboratoire sans produit */
    await ouvrirListe(LABOS.vide);
    await p.click(`#ep-groupe-liste div[data-nom="${LABOS.vide}"]`);
    await p.waitForFunction(() => /Aucun produit trouvé/.test((document.querySelector('#ep-corps .ep-vide') || {}).textContent || ''), null, { timeout: 20000 }).catch(() => {});
    const vide = await p.evaluate(() => document.querySelector('#ep-corps .ep-vide').textContent);
    ok('Laboratoire sans produit : « Aucun produit trouvé pour le laboratoire « ' + LABOS.vide + ' ». »', vide === 'Aucun produit trouvé pour le laboratoire «\u00a0' + LABOS.vide + '\u00a0».', vide);

    /* 9. ergonomie */
    for (const [w, h] of [[1280, 600], [1366, 768], [1920, 1080]]) {
      await p.setViewportSize({ width: w, height: h });
      await ouvrirListe(M + 'LABO');
      await p.click(`#ep-groupe-liste div[data-nom="${LABOS.alpha}"]`);
      await attendreTableau(50);
      const g = await p.evaluate(() => { const t = document.querySelector('table'), z = document.querySelector('.ep-groupe').getBoundingClientRect();
        return { deborde: t.scrollWidth > t.parentNode.clientWidth + 1, groupe: z.top >= 0 && z.bottom <= innerHeight, horizontal: document.documentElement.scrollWidth > innerWidth + 1 }; });
      ok('Ergonomie ' + w + ' × ' + h + ' : sélecteur visible sans défiler, tableau sans débordement horizontal', !g.deborde && g.groupe && !g.horizontal, JSON.stringify(g));
    }

    /* 10. acces sans session : nom et nombre seulement */
    const brut = await (await b.newContext()).request.get(URL0 + '/api/v1/espace-produit/groupes?type=labo&q=' + encodeURIComponent(M));
    const oBrut = await brut.json();
    ok('Sans session : liste des groupes servie (200), clés id / nom / produits seulement', brut.status() === 200 && oBrut.data.length === 3
      && oBrut.data.every((x) => Object.keys(x).sort().join(',') === 'id,nom,produits'), brut.status() + ' ' + JSON.stringify(oBrut.data[0]));
    const toutVide = await (await b.newContext()).request.get(URL0 + '/api/v1/espace-produit/recherche');
    ok('Sans texte, DCI, laboratoire ni gamme : la recherche ne rend rien', (await toutVide.json()).total === 0);
    ok('Aucune erreur JavaScript', err.length === 0, err.join(' | '));
  } catch (e) {
    ok('Parcours sans exception', false, e.stack);
  } finally {
    if (rattaches.length) {
      q(`UPDATE t_famille SET laboratoire_id = NULL WHERE lg_FAMILLE_ID IN ('${rattaches.join("','")}') AND laboratoire_id IN (SELECT id FROM laboratoire WHERE libelle LIKE '${M}%')`);
      q(`UPDATE t_famille SET gamme_id = NULL WHERE lg_FAMILLE_ID IN ('${rattaches.join("','")}') AND gamme_id IN (SELECT id FROM gamme_produit WHERE libelle LIKE '${M}%')`);
    }
    if (rattaches.length) {
      q(`DELETE FROM t_famille_history WHERE lg_FAMILLE_ID IN ('${rattaches.join("','")}') AND dt_CREATED >= '${debut}'`);
    }
    q(`DELETE FROM laboratoire WHERE libelle LIKE '${M}%'`);
    q(`DELETE FROM gamme_produit WHERE libelle LIKE '${M}%'`);
    await b.close();
    ok('Bilan : laboratoires, gammes et produits comme avant (seules les données ZZE2E ont été créées puis retirées)',
      q('SELECT COUNT(*) FROM laboratoire') === avantLabos && q('SELECT COUNT(*) FROM gamme_produit') === avantGammes && empreinteProduits() === empreinteAvant && historique() === historiqueAvant, historique() + ' / ' + historiqueAvant);
    const e = res.filter((r) => !r.c).length;
    console.log('\n' + (res.length - e) + '/' + res.length + (e ? ' ECHEC' : ' OK'));
    process.exit(e ? 1 : 0);
  }
})();
