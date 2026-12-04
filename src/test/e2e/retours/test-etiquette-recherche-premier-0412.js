/* GESTION ETIQUETTE > « Creer » (etiquetage massif) : LA RECHERCHE NE CHOISIT PLUS D'OFFICE LE PREMIER ARTICLE
 * (retour de l'utilisateur, 04/12/2026).
 *
 * Constat : en tapant un nom, le champ « Article » se completait avec le premier resultat (typeAhead) alors que la
 * liste en proposait plusieurs ; il fallait appuyer une fois sur la touche d'effacement pour revoir les autres. La
 * vente et la commande ont deja ete corrigees de la meme facon (typeAhead retire).
 * Attendu : le champ garde exactement le texte tape, la liste montre tous les resultats, rien n'est choisi tant que
 * l'utilisateur ne choisit pas ; une seule touche d'effacement retire un caractere tape et relance la recherche ;
 * le choix au clavier (fleche bas, Entree) et a la souris marche toujours.
 *
 * Vrai chemin (admin) : menu de la gestion des etiquettes, bouton « Creer », frappe au clavier dans « Article ».
 * Jeux d'essai : trois debuts de nom differents, chacun partage par plusieurs articles actifs (lus en base, noms de
 * produits, aucune donnee nominative). Lecture seule : rien n'est ecrit en base.
 * Controles, pour chaque texte :
 *  - texte du champ = texte tape, aucun article retenu (id produit vide), liste ouverte avec plusieurs lignes ;
 *  - rapprochement : lignes de la liste = articles renvoyes par le serveur pour ce texte ;
 *  - une touche d'effacement : texte tape moins un caractere, nouvelle liste, toujours aucun article retenu ;
 *  - choix au clavier (fleche bas puis Entree) : l'article surligne est retenu, curseur dans la quantite ;
 *  - choix a la souris sur la 2e ligne : c'est bien la 2e ligne qui est retenue ;
 *  - aucune erreur JavaScript, aucune fenetre du navigateur.
 */
const { chromium } = require('playwright-core');
const ENV_E2E = require('../outils/poste');
const { execFileSync } = require('child_process');
const { connexion, ouvrirMenu, cliquer } = require('../outils/vues');
const res = [];
function ok(n, c, d) { res.push({ n, c: !!c }); console.log((c ? 'PASS' : 'FAIL') + '  ' + n + (d !== undefined ? '  [' + String(d).slice(0, 400) + ']' : '')); }
const q = (s) => execFileSync('mariadb', [...ENV_E2E.MARIADB, '--default-character-set=utf8mb4', ENV_E2E.BASE, '-sN', '-e', s], { encoding: 'utf8' }).replace(/\r/g, '').trim();

/* debuts de nom (5 lettres) partages par 3 a 15 articles actifs, sans espace ni caractere special */
const prefixes = q(`SELECT p FROM (SELECT UPPER(LEFT(str_DESCRIPTION, 5)) p, COUNT(*) n FROM t_famille
    WHERE str_STATUT = 'enable' AND str_DESCRIPTION REGEXP '^[A-Za-z]{5}' GROUP BY p HAVING n BETWEEN 3 AND 15) x
  ORDER BY n DESC, p LIMIT 3`).split('\n').filter(Boolean);

(async () => {
  if (prefixes.length < 3) { console.log('Pas assez de jeux d\'essai en base : ' + prefixes.join(',')); process.exit(1); }
  const b = await ENV_E2E.lancer(chromium);
  try {
    const p = await (await b.newContext({ viewport: { width: 1366, height: 768 } })).newPage();
    const erreurs = [], dialogues = [];
    p.on('pageerror', (e) => erreurs.push(e.message));
    p.on('dialog', (d) => { dialogues.push(d.message()); d.dismiss().catch(() => {}); });
    await connexion(p, ENV_E2E.LOGIN, 'e2etest');
    const lib = await p.evaluate(() => { const n = Ext.ComponentQuery.query('navigation')[0].getStore().getRootNode().findChild('id', 'etiquette', true);
      return n ? [n.parentNode.get('text'), n.get('text')] : null; });
    if (!lib) { throw new Error('menu etiquette absent pour ce compte'); }
    await ouvrirMenu(p, lib[0], lib[1]);
    await p.waitForFunction(() => Ext.ComponentQuery.query('etiquette').some((x) => x.isVisible(true)), null, { timeout: 60000 });
    await p.waitForTimeout(1500);
    await cliquer(p, 'etiquette button[text=Creer]');
    await p.waitForFunction(() => Ext.getCmp('str_NAME') && Ext.getCmp('str_NAME').isVisible(true), null, { timeout: 30000 });
    await p.waitForTimeout(1500);

    const etat = () => p.evaluate(() => {
      const c = Ext.getCmp('str_NAME'), st = c.getStore(), pk = c.getPicker ? c.picker : null;
      return { texte: c.getRawValue(), id: Ext.getCmp('lg_FAMILLE_ID_VENTE').getValue() || '', ouverte: !!(c.isExpanded && pk && pk.isVisible()),
        lignes: st.getCount(), charge: st.isLoading(), noms: st.data.items.map((r) => r.get('str_DESCRIPTION')),
        ids: st.data.items.map((r) => r.get('lg_FAMILLE_ID')), quantite: !!(Ext.getCmp('int_QUANTITE') && Ext.getCmp('int_QUANTITE').hasFocus) };
    });
    /* attend la reponse du serveur pour le texte courant (liste chargee, requete du meme texte) */
    const attendreListe = async (texte) => {
      await p.waitForFunction((t) => { const c = Ext.getCmp('str_NAME'); return c.lastQuery === t && !c.getStore().isLoading() && c.getStore().getCount() > 0; },
        texte, { timeout: 30000 });
      await p.waitForTimeout(600);
    };
    const viderChamp = async () => {
      await p.evaluate(() => { const c = Ext.getCmp('str_NAME'); c.collapse(); c.clearValue(); c.lastQuery = null; Ext.getCmp('lg_FAMILLE_ID_VENTE').setValue(''); });
      const id = await p.evaluate(() => Ext.getCmp('str_NAME').inputEl.dom.id);
      await p.click('#' + id);
    };
    const serveur = (texte) => p.evaluate(async (t) => {
      const st = Ext.getCmp('str_NAME').getStore(), px = st.getProxy();
      const prm = Object.assign({}, px.extraParams || {}, { query: t, page: 1, start: 0, limit: Ext.getCmp('str_NAME').pageSize });
      const url = px.url + (px.url.indexOf('?') < 0 ? '?' : '&') + Ext.Object.toQueryString(prm);
      const r = await fetch(url, { credentials: 'same-origin' }); const j = await r.json();
      const racine = (px.reader && px.reader.root) || 'data';
      return (j[racine] || j.data || j.results || []).map((x) => x.lg_FAMILLE_ID);
    }, texte);

    for (const [i, pre] of prefixes.entries()) {
      const texte = pre.slice(0, 4 + (i % 2));
      await viderChamp();
      await p.keyboard.type(texte, { delay: 130 });
      await attendreListe(texte);
      let e = await etat();
      ok(`« ${texte} » : le champ garde le texte tapé, aucun article choisi d'office`, e.texte.toUpperCase() === texte.toUpperCase() && e.id === '',
        JSON.stringify({ texte: e.texte, id: e.id }));
      ok(`« ${texte} » : liste ouverte avec plusieurs articles`, e.ouverte && e.lignes > 1, JSON.stringify({ ouverte: e.ouverte, lignes: e.lignes }));
      const ref = await serveur(texte);
      ok(`« ${texte} » : lignes de la liste = réponse du serveur (rapprochement)`, JSON.stringify(ref) === JSON.stringify(e.ids), e.ids.length + ' / ' + ref.length);

      /* une seule touche d'effacement */
      await p.keyboard.press('Backspace');
      const court = texte.slice(0, -1);
      /* ancien code : l'effacement ne retire que la partie completee, aucune nouvelle recherche ne part */
      const relance = await attendreListe(court).then(() => true, () => false);
      e = await etat();
      ok(`« ${texte} » puis effacement : une nouvelle recherche part pour « ${court} »`, relance, JSON.stringify({ texte: e.texte }));
      if (!relance) { continue; }
      ok(`« ${texte} » puis effacement : texte « ${court} », nouvelle liste, toujours aucun choix`,
        e.texte.toUpperCase() === court.toUpperCase() && e.id === '' && e.ouverte && e.lignes > 1, JSON.stringify({ texte: e.texte, id: e.id, lignes: e.lignes }));

      if (i === 0) {
        /* choix au clavier : fleche bas puis Entree retient l'article surligne */
        const surligne = async () => p.evaluate(() => { const c = Ext.getCmp('str_NAME'), sel = c.picker.getSelectionModel().getSelection()[0]
          || c.picker.highlightedItem && c.picker.getRecord(c.picker.highlightedItem); return sel ? sel.get('lg_FAMILLE_ID') : null; });
        await p.keyboard.press('ArrowDown');
        await p.waitForTimeout(300);
        const vise = await surligne();
        await p.keyboard.press('Enter');
        await p.waitForTimeout(800);
        e = await etat();
        ok('Choix au clavier (flèche bas, Entrée) : l\'article surligné est retenu, curseur dans la quantité', vise && e.id === vise && e.quantite, JSON.stringify({ vise, id: e.id, quantite: e.quantite }));
      }
      if (i === 1) {
        /* choix a la souris : 2e ligne */
        const vise = e.ids[1];
        const r = await p.evaluate(() => { const b = Ext.getCmp('str_NAME').picker.getNode(1).getBoundingClientRect(); return { x: b.left + b.width / 2, y: b.top + b.height / 2 }; });
        await p.mouse.click(r.x, r.y);
        await p.waitForTimeout(800);
        e = await etat();
        ok('Choix à la souris sur la 2e ligne : c\'est la 2e ligne qui est retenue', e.id === vise, JSON.stringify({ vise, id: e.id }));
      }
    }
    ok('Aucune erreur JavaScript, aucune fenêtre du navigateur', erreurs.length === 0 && dialogues.length === 0, erreurs.concat(dialogues).join(' | '));
    await cliquer(p, 'doEtiquette button[text=Annuler]').catch(() => {});
  } catch (e) {
    ok('Parcours sans exception', false, e.stack);
  } finally {
    await b.close();
  }
  const n = res.filter((r) => r.c).length;
  console.log('===== ' + n + '/' + res.length + (n === res.length ? ' PASS' : ' ECHEC') + ' =====');
  process.exit(n === res.length ? 0 : 1);
})();
