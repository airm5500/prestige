/* MENUS ANCIENS (retour du 06/12) : les 42 sous-menus qui existaient avant les libelles courts du 12/10 retrouvent
 * leur libelle d'origine (V8.3.1), par exemple « Liste des articles vendus récap » et non « Articles vendus récap ».
 *
 * 1. Coherence de la migration, sans rien ecrire : V8.3.1 est rejouee sur une table temporaire du meme nom (elle
 *    masque la vraie pour la seule connexion du test). Serie A : chacun des 42 menus porte son libelle court de
 *    V6.9.134 (actif ou desactive) et doit retrouver son libelle d'origine. Serie B : cas a garder tels quels (menu
 *    renomme a la main, meme texte avec une autre casse, infobulle vide, NULL ou plus courte, menus nouveaux,
 *    composant inconnu). Les compteurs viennent du resultat SQL ; un deuxieme passage ne change rien ; la vraie table
 *    est identique avant et apres.
 * 2. Rapprochement base : chacun des 42 menus est present une fois, porte son libelle d'origine, infobulle inchangee ;
 *    les 5 menus nouveaux gardent leur libelle court.
 * 3. Rapprochement ecran, par le vrai chemin : arbre des menus (par identifiant de menu) = base ; clic sur chaque menu
 *    parent qui contient un menu ancien, puis lecture du volet flottant : libelle de la base, en entier, dans la
 *    fenetre (1280×720) ; infobulle au survol ; clic sur « Liste des articles vendus récap » : l'ecran s'ouvre.
 * 4. Bilan avant / apres : `INSTANTANE=f node test --photo` avant le deploiement ; apres, avec INSTANTANE=f : les 42
 *    descriptions (et elles seules) passent du libelle court au libelle d'origine, toutes les autres colonnes et
 *    lignes sont identiques.
 */
const { chromium } = require('playwright-core');
const fs = require('fs');
const path = require('path');
const ENV_E2E = require('../outils/poste');
const V = require('../outils/vues');
const { execFileSync } = require('child_process');
const ANCIENS = require('./libelles-menus-anciens');

const MIGRATION = path.join(__dirname, '../../../main/resources/db/migration/V8.3.1__menus_anciens_libelles_origine.sql');
const res = [];
function ok(n, c, d) { res.push({ n, c: !!c }); console.log((c ? 'PASS' : 'FAIL') + '  ' + n + (d ? '  [' + String(d).slice(0, 600) + ']' : '')); }
const q = (s) => execFileSync('mariadb', [...ENV_E2E.MARIADB, '--default-character-set=utf8mb4', '--raw', ENV_E2E.BASE, '-sN'],
  { input: s, encoding: 'utf8' }).replace(/\r\n/g, '\n').replace(/^\n+|\n+$/g, ''); /* pas de trim : colonnes vides en fin de ligne */
const sql = (v) => (v === null ? 'NULL' : "'" + String(v).replace(/'/g, "''") + "'");
const COMPOSANTS = Object.keys(ANCIENS);
const infobulle = (a) => a.infobulle || a.ancien;
const NOUVEAUX = { etiquetagepro: 'Étiquettage Pro', avisclients: 'Avis clients', fideliteclients: 'Points fidélité',
  pointagebl: 'Pointer BL et avoirs', analysecommande: 'Prévisions' };
const COLONNES = ['lg_SOUS_MENU_ID', 'str_COMPOSANT', 'str_DESCRIPTION', 'str_VALUE', 'str_IMAGE_CSS', 'lg_MENU_ID', 'int_PRIORITY',
  'str_URL', 'str_Status', 'P_KEY', 'dt_CREATED', 'dt_UPDATED', 'icon_CLASS'];
const photo = () => q("SELECT CONCAT_WS('\\t', " + COLONNES.map((c) => "IFNULL(" + c + ", '<null>')").join(', ')
  + ') FROM t_sous_menu ORDER BY lg_SOUS_MENU_ID').split('\n').map((l) => l.split('\t'));

if (process.argv.includes('--photo')) {
  const f = process.env.INSTANTANE || 'instantane-sous-menus.json';
  fs.writeFileSync(f, JSON.stringify(photo()));
  console.log('photo de t_sous_menu ecrite : ' + f);
  process.exit(0);
}

function rejouer(cas) {
  const migration = fs.readFileSync(MIGRATION, 'utf8');
  const inserts = cas.map((x, i) => `INSERT INTO t_sous_menu (lg_SOUS_MENU_ID, str_COMPOSANT, str_DESCRIPTION, str_VALUE, str_Status) VALUES (${sql('zze2e' + String(i).padStart(3, '0'))}, ${sql(x.c)}, ${sql(x.d)}, ${sql(x.v)}, ${sql(x.s || 'enable')});`).join('\n');
  const lire = "SELECT CONCAT(lg_SOUS_MENU_ID, '\\t', str_DESCRIPTION, '\\t', IFNULL(str_VALUE, '<null>'), '\\t', str_Status) FROM t_sous_menu ORDER BY lg_SOUS_MENU_ID;";
  const sortie = q(`CREATE TEMPORARY TABLE zze2e_modele LIKE t_sous_menu;\nCREATE TEMPORARY TABLE t_sous_menu LIKE zze2e_modele;\n${inserts}\n`
    + `SELECT '#0';\n${lire}\n${migration}\nSELECT '#1';\n${lire}\n${migration}\nSELECT '#2';\n${lire}\n`
    + 'DROP TEMPORARY TABLE t_sous_menu;\nDROP TEMPORARY TABLE zze2e_modele;');
  const blocs = sortie.split(/^#\d$/m).map((b) => b.trim()).slice(1);
  const lu = (b) => b.split('\n').map((l) => { const [id, d, v, s] = l.split('\t'); return { id, d, v, s }; });
  return { avant: lu(blocs[0]), apres: lu(blocs[1]), deux: blocs[2] === blocs[1] };
}

function coherenceMigration() {
  if (!fs.existsSync(MIGRATION)) { ok('Migration V8.3.1 présente', false, MIGRATION); return; }
  const reelAvant = JSON.stringify(photo());
  /* serie A : un cas de retour par menu ancien, un sur cinq desactive */
  const A = COMPOSANTS.map((c, i) => ({ c, d: ANCIENS[c].court, v: infobulle(ANCIENS[c]), s: i % 5 === 0 ? 'disable' : 'enable', attendu: ANCIENS[c].ancien }));
  /* serie B : cas a garder tels quels */
  const B = [];
  COMPOSANTS.forEach((c, i) => {
    const a = ANCIENS[c];
    const k = i % 6;
    if (k === 0) B.push({ c, d: 'Renommé à la main ' + i, v: infobulle(a) });
    else if (k === 1) B.push({ c, d: a.court.toLowerCase() === a.court ? a.court.toUpperCase() : a.court.toLowerCase(), v: infobulle(a) });
    else if (k === 2) B.push({ c, d: a.court, v: '' });
    else if (k === 3) B.push({ c, d: a.court, v: null });
    else if (k === 4) B.push({ c, d: a.court, v: a.court.slice(0, 3) });
    else B.push({ c, d: a.ancien, v: infobulle(a) });
  });
  Object.entries(NOUVEAUX).forEach(([c, d]) => B.push({ c, d, v: d + ' : explication plus longue que le libellé' }));
  B.push({ c: 'zze2e_autre', d: 'Articles vendus récap', v: 'Liste des articles vendus récap' });
  B.forEach((x) => { x.attendu = x.d; });
  /* serie C (2e retour de Codex, base appaul) : infobulle aux accents abimes (« r?®cap », « Ã© », « � ») : le libelle
     d'origine de reference est pose, jamais le texte abime ; l'infobulle reste telle quelle */
  const ABIMES = ['?®', 'Ã©', '�'];
  const C = ['articlevendurecapitulatif', 'saisieperime', 'recaptableaupharma', 'balanceagee', 'clientdesactive', 'abcmanager'].map((c, i) => {
    const a = ANCIENS[c];
    return { c, d: a.court, v: infobulle(a).replace(/[éèâ]/, ABIMES[i % 3]) + (/[éèâ]/.test(infobulle(a)) ? '' : ABIMES[i % 3]), s: 'enable', attendu: a.ancien };
  });
  const cas = A.concat(B).concat(C);
  const r = rejouer(cas);
  const ecarts = [];
  cas.forEach((x, i) => {
    const l = r.apres[i];
    if (!l || l.d !== x.attendu) ecarts.push(x.c + ' : « ' + (l && l.d) + ' » au lieu de « ' + x.attendu + ' »');
    if (l && l.v !== (x.v === null ? '<null>' : x.v)) ecarts.push(x.c + ' : infobulle changée');
    if (l && l.s !== (x.s || 'enable')) ecarts.push(x.c + ' : statut changé');
  });
  ok('Migration : ' + cas.length + ' cas variés, chacun au résultat attendu (infobulle et statut intacts)', ecarts.length === 0 && r.apres.length === cas.length, ecarts.join(' | '));
  const rendus = r.apres.filter((l, i) => l.d !== r.avant[i].d);
  const rang = (l) => Number(l.id.slice(5));
  const rendusA = rendus.filter((l) => rang(l) < A.length).length;
  const rendusC = rendus.filter((l) => rang(l) >= A.length + B.length).length;
  ok('Migration : les 42 menus anciens rendus (série A), les ' + C.length + ' infobulles abîmées remplacées par la référence (série C), aucun cas de la série B touché (compté sur le résultat SQL)',
    rendusA === COMPOSANTS.length && rendusC === C.length && rendus.length === COMPOSANTS.length + C.length, rendusA + ' + ' + rendusC + ' / ' + rendus.length);
  ok('Migration : un deuxième passage ne change rien', r.deux);
  ok('Migration : la vraie table est identique avant et après', JSON.stringify(photo()) === reelAvant);
}

(async () => {
  coherenceMigration();

  /* rapprochement base */
  const lignes = q("SELECT str_COMPOSANT, str_DESCRIPTION, IFNULL(str_VALUE, '<null>') FROM t_sous_menu WHERE str_COMPOSANT IN ("
    + COMPOSANTS.map(sql).join(',') + ')').split('\n').filter(Boolean).map((l) => l.split('\t'));
  const base = new Map(lignes.map(([c, d, v]) => [c, { d, v }]));
  const absents = COMPOSANTS.filter((c) => !base.has(c));
  ok('Base : les 42 menus anciens présents, une ligne chacun', lignes.length === COMPOSANTS.length && base.size === COMPOSANTS.length,
    lignes.length + ' lignes, ' + base.size + ' menus' + (absents.length ? ' ; absents : ' + absents.join(', ') : ''));
  const ecartsBase = COMPOSANTS.filter((c) => base.has(c) && base.get(c).d !== ANCIENS[c].ancien).map((c) => c + ' = ' + base.get(c).d);
  ok('Base : chaque menu ancien porte son libellé d\'origine', base.size > 0 && ecartsBase.length === 0, ecartsBase.join(' | '));
  ok('Base : exemple « Liste des articles vendus récap »', base.get('articlevendurecapitulatif') && base.get('articlevendurecapitulatif').d === 'Liste des articles vendus récap',
    base.get('articlevendurecapitulatif') && base.get('articlevendurecapitulatif').d);
  const ecartsAide = COMPOSANTS.filter((c) => base.has(c) && base.get(c).v !== infobulle(ANCIENS[c])).map((c) => c + ' = ' + base.get(c).v);
  ok('Base : infobulles inchangées', base.size > 0 && ecartsAide.length === 0, ecartsAide.join(' | '));
  const nouveaux = q("SELECT str_COMPOSANT, str_DESCRIPTION FROM t_sous_menu WHERE str_COMPOSANT IN (" + Object.keys(NOUVEAUX).map(sql).join(',') + ')')
    .split('\n').filter(Boolean).map((l) => l.split('\t'));
  const ecartsNouveaux = Object.keys(NOUVEAUX).filter((c) => !nouveaux.some((n) => n[0] === c && n[1] === NOUVEAUX[c]));
  ok('Base : les 5 menus nouveaux gardent leur libellé court', nouveaux.length === 5 && ecartsNouveaux.length === 0, ecartsNouveaux.join(', ') + ' ' + JSON.stringify(nouveaux));

  /* bilan avant / apres */
  if (process.env.INSTANTANE) {
    if (!fs.existsSync(process.env.INSTANTANE)) {
      ok('Bilan : photo d\'avant présente', false, process.env.INSTANTANE);
    } else {
      const avant = new Map(JSON.parse(fs.readFileSync(process.env.INSTANTANE, 'utf8')).map((l) => [l[0], l]));
      if ([...avant.values()].some((l) => l.length !== COLONNES.length)) { ok('Bilan : photo d\'avant au format actuel (' + COLONNES.length + ' colonnes)', false, process.env.INSTANTANE); }
      const apres = photo();
      const iD = COLONNES.indexOf('str_DESCRIPTION');
      const fautes = [];
      let rendus = 0;
      apres.forEach((l) => {
        const a = avant.get(l[0]);
        if (!a) { fautes.push('ligne ajoutée ' + l[1]); return; }
        COLONNES.forEach((col, k) => {
          if (a[k] === l[k]) return;
          const ref = ANCIENS[l[1]];
          if (k === iD && ref && a[k] === ref.court && l[k] === ref.ancien) { rendus++; return; }
          fautes.push(l[1] + '.' + col + ' : « ' + a[k] + ' » → « ' + l[k] + ' »');
        });
      });
      if (apres.length !== avant.size) fautes.push('lignes : ' + avant.size + ' → ' + apres.length);
      ok('Bilan : les 42 descriptions passent du libellé court au libellé d\'origine, rien d\'autre ne change',
        rendus === COMPOSANTS.length && fautes.length === 0, rendus + ' rendus' + (fautes.length ? ' ; ' + fautes.join(' | ') : ''));
    }
  }

  /* rapprochement ecran, par le vrai chemin */
  const b = await ENV_E2E.lancer(chromium);
  const p = await (await b.newContext({ viewport: { width: 1280, height: 720 } })).newPage();
  const err = []; p.on('pageerror', (e) => err.push(String(e.message)));
  try {
    await V.connexion(p, ENV_E2E.LOGIN, 'e2etest');
    const arbre = await p.evaluate((ids) => {
      const s = Ext.ComponentQuery.query('navigation')[0].getStore();
      return ids.map((id) => { const n = s.getNodeById(id); return n ? { id, text: n.get('text'), parent: n.parentNode.get('text'), aide: (n.raw && n.raw.aide) || '' } : null; }).filter(Boolean);
    }, COMPOSANTS);
    const ecartsArbre = arbre.filter((n) => !base.has(n.id) || n.text !== base.get(n.id).d).map((n) => n.id + ' = ' + n.text);
    ok('Arbre : chaque menu ancien visible (par son identifiant) affiche le libellé de la base', arbre.length > 0 && ecartsArbre.length === 0,
      arbre.length + ' visibles' + (ecartsArbre.length ? ' ; ' + ecartsArbre.join(' | ') : ''));

    /* volet flottant de chaque menu parent : clic reel sur la ligne du parent, comme l'utilisateur */
    const parents = [...new Set(arbre.map((n) => n.parent))];
    const vus = new Set();
    const coupes = [];
    const deborde = [];
    for (const parent of parents) {
      const visible = (sel) => p.locator(sel).filter({ visible: true });
      if (await visible('.prestige-nav .x-grid-row').count() === 0) {
        const id = await p.evaluate(() => { const n = Ext.ComponentQuery.query('navigation')[0]; return n.placeholder ? n.placeholder.getId() : null; });
        await p.click('#' + id);
        await visible('.prestige-nav .x-grid-row').first().waitFor({ timeout: 10000 });
        await p.waitForTimeout(1000); /* fin de l'animation d'ouverture du volet */
      }
      const exact =new RegExp('^\\s*' + parent.replace(/[.*+?^${}()|[\]\\]/g, '\\$&') + '\\s*$');
      await visible('.prestige-nav .x-grid-row').filter({ has: p.getByText(exact) }).first().click();
      await visible('.prestige-flyout-menu .x-menu-item').first().waitFor({ timeout: 10000 });
      const mesure = await p.evaluate(() => {
        const menus = Array.from(document.querySelectorAll('.prestige-flyout-menu')).filter((m) => m.offsetParent !== null);
        const m = menus[menus.length - 1];
        return Array.from(m.querySelectorAll('.x-menu-item')).filter((it) => it.querySelector('.x-menu-item-text')).map((it) => {
          it.scrollIntoView({ block: 'nearest' });
          const span = it.querySelector('.x-menu-item-text span:last-child') || it.querySelector('.x-menu-item-text');
          const txt = it.querySelector('.x-menu-item-text');
          const r = it.getBoundingClientRect();
          return { texte: (span ? span.textContent : it.textContent).trim(), coupe: txt.scrollWidth > txt.clientWidth + 1 || (span && span.getBoundingClientRect().right > r.right + 1), droite: Math.round(r.right) };
        });
      });
      /* rectangle entier du volet dans la fenetre (2e retour de Codex) */
      const cadre = await p.evaluate(() => {
        const menus = Array.from(document.querySelectorAll('.prestige-flyout-menu')).filter((m) => m.offsetParent !== null);
        const r = menus[menus.length - 1].getBoundingClientRect();
        return { g: r.left, h: r.top, d: r.right, b: r.bottom, lw: window.innerWidth, lh: window.innerHeight };
      });
      if (cadre.g < 0 || cadre.h < 0 || cadre.d > cadre.lw + 0.5 || cadre.b > cadre.lh + 0.5) deborde.push('volet ' + parent + ' ' + JSON.stringify(cadre));
      for (const n of arbre.filter((x) => x.parent === parent)) {
        const it = mesure.find((x) => x.texte === n.text);
        if (!it) { coupes.push(n.text + ' (absent du volet ' + parent + ')'); continue; }
        vus.add(n.id);
        if (it.coupe) coupes.push(n.text);
        if (it.droite > 1280) deborde.push(n.text + ' (' + it.droite + ' px)');
        /* au survol reel (gras et glissade de l'entree active) : le texte reste dans la zone visible du volet, aucun
           ancetre qui rogne (overflow autre que visible) ne le coupe */
        const loc = visible('.prestige-flyout-menu .x-menu-item').filter({ has: p.getByText(new RegExp('^\\s*' + n.text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&') + '\\s*$')) }).first();
        await loc.evaluate((e) => e.scrollIntoView({ block: 'nearest' }));
        await loc.hover();
        await p.waitForTimeout(350); /* transition de 0,18 s */
        const rogne = await loc.evaluate((it) => {
          const span = it.querySelector('.x-menu-item-text span:last-child') || it.querySelector('.x-menu-item-text');
          const t = span.getBoundingClientRect();
          for (let e = span.parentElement; e && e !== document.body; e = e.parentElement) {
            const st = getComputedStyle(e);
            if (st.overflowX !== 'visible' || st.overflow !== 'visible') {
              const r = e.getBoundingClientRect();
              const bord = r.left + e.clientLeft + e.clientWidth;
              if (t.right > bord + 0.5) return Math.round((t.right - bord) * 100) / 100 + ' px (' + (e.className || e.tagName).toString().slice(0, 40) + ')';
            }
          }
          return '';
        });
        if (rogne) coupes.push(n.text + ' au survol : ' + rogne);
      }
      await p.keyboard.press('Escape');
      await p.mouse.move(640, 400); /* la souris quitte le volet : il se referme comme pour l'utilisateur */
      await p.waitForTimeout(1500);
    }
    ok('Volets : chaque menu ancien visible est dans le volet de son parent, libellé de la base', vus.size === arbre.length && coupes.filter((c) => /absent/.test(c)).length === 0,
      vus.size + ' / ' + arbre.length + ' ; ' + coupes.filter((c) => /absent/.test(c)).join(' | '));
    ok('Ergonomie : aucun libellé ancien coupé dans les volets, au repos et au survol (1280×720)', vus.size > 0 && coupes.filter((c) => !/absent/.test(c)).length === 0, coupes.join(' | '));
    ok('Ergonomie : aucun volet ne sort de la fenêtre', vus.size > 0 && deborde.length === 0, deborde.join(' | '));
    const courts = arbre.filter((n) => n.text === ANCIENS[n.id].court);
    ok('Écran : aucun libellé court de V6.9.134 affiché', courts.length === 0, courts.map((n) => n.text).join(' | '));

    /* infobulle au survol et ouverture de l'ecran */
    const avr = arbre.find((n) => n.id === 'articlevendurecapitulatif');
    if (!avr) { ok('Écran : « Liste des articles vendus récap » dans les droits du compte d\'essai', false); } else {
      await V.ouvrirMenu(p, avr.parent, 'Liste des articles vendus récap').catch((e) => ok('Écran : clic sur « Liste des articles vendus récap »', false, e.message));
      await p.waitForFunction(() => Ext.ComponentQuery.query('articlevendurecapitulatif').some((c) => c.isVisible(true)), null, { timeout: 60000 })
        .then(() => ok('Écran : clic sur « Liste des articles vendus récap » : l\'écran s\'ouvre', true))
        .catch((e) => ok('Écran : clic sur « Liste des articles vendus récap » : l\'écran s\'ouvre', false, e.message));
    }

    /* infobulles : l'application n'en montre une que si le texte de str_VALUE depasse le libelle de plus de 5 caracteres
       (ws_tree_menu.jsp) ; libelle d'origine rendu = plus d'infobulle en double, comme avant le 12/10 */
    const aideAttendue = (n) => { const v = base.get(n.id).v; return v !== '<null>' && v.trim().length > n.text.trim().length + 5 ? v.trim() : ''; };
    const ecartsBulle = arbre.filter((n) => n.aide !== aideAttendue(n)).map((n) => n.id + ' : « ' + n.aide + ' » au lieu de « ' + aideAttendue(n) + ' »');
    ok('Arbre : infobulle de chaque menu ancien = règle de l\'application sur la base', arbre.length > 0 && ecartsBulle.length === 0, ecartsBulle.join(' | '));
    /* survol reel : un menu sans infobulle (articles vendus) et, s'il est visible, un menu qui en garde une */
    const survoler = async (n) => {
      const visible = (sel) => p.locator(sel).filter({ visible: true });
      await p.keyboard.press('Escape');
      await p.mouse.move(640, 400);
      await p.waitForTimeout(1500); /* le volet se referme quand la souris le quitte */
      if (await visible('.prestige-nav .x-grid-row').count() === 0) {
        const id = await p.evaluate(() => { const v = Ext.ComponentQuery.query('navigation')[0]; return v.placeholder ? v.placeholder.getId() : null; });
        await p.click('#' + id);
        await visible('.prestige-nav .x-grid-row').first().waitFor({ timeout: 10000 });
        await p.waitForTimeout(1000); /* fin de l'animation d'ouverture du volet */
      }
      const esc = (t) => t.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
      await visible('.prestige-nav .x-grid-row').filter({ has: p.getByText(new RegExp('^\\s*' + esc(n.parent) + '\\s*$')) }).first().click();
      const item = visible('.prestige-flyout-menu .x-menu-item').filter({ has: p.getByText(new RegExp('^\\s*' + esc(n.text) + '\\s*$')) }).first();
      await item.evaluate((e) => e.scrollIntoView({ block: 'nearest' }));
      await item.hover();
      return p.waitForFunction(() => { const t = Array.from(document.querySelectorAll('.x-tip')).filter((e) => e.offsetParent !== null).map((e) => e.textContent.trim()).filter(Boolean); return t.length ? t.join(' | ') : null; }, null, { timeout: 4000 })
        .then((h) => h.jsonValue()).catch(() => '');
    };
    if (avr) {
      const bulle = await survoler(avr);
      ok('Survol de « Liste des articles vendus récap » : pas d\'infobulle qui répète le libellé', bulle === '', bulle);
    }
    const avecAide = arbre.find((n) => aideAttendue(n));
    if (avecAide) {
      const bulle = await survoler(avecAide);
      ok('Survol de « ' + avecAide.text + ' » : infobulle de la base', bulle.indexOf(aideAttendue(avecAide)) >= 0, bulle);
    }
    ok('Aucune erreur de page', err.length === 0, err.join(' | '));
  } catch (e) {
    ok('deroulement', false, e.stack);
  } finally {
    await b.close();
    const ko = res.filter((x) => !x.c).length;
    console.log('\n' + (res.length - ko) + '/' + res.length + ' verifications');
    process.exit(ko ? 1 : 0);
  }
})();
