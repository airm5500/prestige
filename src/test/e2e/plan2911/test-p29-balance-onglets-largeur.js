/* DEMANDE DU 29/11, POINT 1 : Balance vente caisse et CA par emplacement et famille, par le vrai écran.
 *  - le sélecteur de période unique (ChampPeriode) sur les onglets « Analyse comparative », « Suivi panier moyen »,
 *    « Évolution par mode de paiement » et « Balance (ancienne) » : un seul champ visible, les deux champs Du / Au
 *    masqués (sur les trois onglets d'analyse, le serveur ne lit les dates qu'en « Période libre » : le champ n'y
 *    apparaît qu'avec elle, et disparaît avec les autres choix) ; un raccourci choisi dans le calendrier lance la
 *    recherche de l'onglet, et la requête porte la période
 *    choisie (rapprochement champ = Du / Au d'origine = paramètres dtStart / dtEnd envoyés), réponse sans erreur ;
 *    libellé « Du / Au » sur les onglets qui ont déjà un choix « Période », « Période » ailleurs ;
 *  - grille « Analyse comparative » à 1280×600 : les colonnes occupent toute la largeur (plus d'espace vide à droite),
 *    et sur grand écran (1920×1080), la place libre va aux colonnes de chiffres ; chiffres en 14 px, taux en 12 px,
 *    aucune valeur tronquée (« 1.106.530.... ») ;
 *  - « CA par emplacement et famille » : le champ période n'apparaît qu'avec « Période libre », les champs Du / Au
 *    restent masqués ; un choix dans le calendrier lance la recherche avec les bonnes dates ;
 *  - aucune fenêtre surgissante, aucune erreur JavaScript. Lecture seule : aucune écriture en base.
 */
const { chromium } = require('playwright-core');
const ENV_E2E = require('../outils/poste');
const V = require('../outils/vues');
const res = [];
function ok(n, c, d) { res.push({ n, c: !!c }); console.log((c ? 'PASS' : 'FAIL') + '  ' + n + (d !== undefined ? '  [' + String(d).slice(0, 500) + ']' : '')); }
const D = (d) => d.toISOString().slice(0, 10);
const jour = (n) => { const d = new Date(); d.setHours(12, 0, 0, 0); d.setDate(d.getDate() + n); return d; };
const HIER = jour(-1);
const AUJ = jour(0);
const debutMois = new Date(AUJ.getFullYear(), AUJ.getMonth(), 1, 12);

const moisPrec = [new Date(AUJ.getFullYear(), AUJ.getMonth() - 1, 1, 12), new Date(AUJ.getFullYear(), AUJ.getMonth(), 0, 12)];
const J1 = AUJ.getDate() > 4 ? jour(-(AUJ.getDate() - 2)) : jour(-4), J2 = AUJ.getDate() > 4 ? jour(-(AUJ.getDate() - 3)) : jour(-3);
/* une periode differente par onglet d'analyse : les trois onglets partagent la reponse d'une meme periode (reprise
 * sans requete), chacun doit donc en demander une nouvelle */
const ONGLETS = [
  { titre: 'Analyse comparative', s: 'Analyse', libelle: 'Du / Au', libre: true, choix: [['Hier', HIER, HIER], ['Ce mois', debutMois, AUJ]] },
  { titre: 'Suivi panier moyen', s: 'Panier', libelle: 'Du / Au', libre: true, choix: [['Mois précédent', moisPrec[0], moisPrec[1]]] },
  { titre: 'Évolution par mode de paiement', s: 'Modes', libelle: 'Du / Au', libre: true, choix: [['calendrier', J1, J2]] },
  { titre: 'Balance (ancienne)', s: 'Ancienne', libelle: 'Période', libre: false, choix: [['Hier', HIER, HIER], ['Ce mois', debutMois, AUJ]] }
];

(async () => {
  const b = await ENV_E2E.lancer(chromium);
  const err = [];
  try {
    const p = await (await b.newContext({ viewport: { width: 1280, height: 600 } })).newPage();
    p.on('pageerror', (e) => err.push(e.message));
    await V.connexion(p, ENV_E2E.LOGIN, 'e2etest');
    const ouvrir = async (xtype, titre) => {
      const menu = await p.evaluate((x) => { const r = Ext.ComponentQuery.query('navigation')[0].getStore().getRootNode().findChild('id', x, true); return r ? [r.parentNode.get('text'), r.get('text')] : null; }, xtype);
      if (menu) { await V.ouvrirMenu(p, menu[0], menu[1]); } else { await p.evaluate(([x, t]) => testextjs.app.getController('App').onLoadNewComponent(x, t, ''), [xtype, titre]); }
      await p.waitForFunction((x) => Ext.ComponentQuery.query(x).length > 0, xtype, { timeout: 60000 });
      await p.waitForTimeout(2500);
      return !!menu;
    };
    /* etat du champ periode d'un ecran : fin / debut = requetes des deux datefields d'origine */
    const etat = (fin, debut) => p.evaluate(([qf, qd]) => { const f = Ext.ComponentQuery.query(qf)[0], d = Ext.ComponentQuery.query(qd)[0], c = f && f.champPeriode;
      return { existe: !!c, visible: !!c && c.isVisible(true), libelle: c ? c.getFieldLabel() : null, texte: c ? c.getValue() : '', du: d.getSubmitValue(), au: f.getSubmitValue(),
        dMasque: !d.isVisible(true), fMasque: !f.isVisible(true), trigger: c && c.triggerEl ? (c.triggerEl.first ? c.triggerEl.first() : c.triggerEl.item(0)).dom.id : null }; }, [fin, debut]);
    const ouvrirCalendrier = async (trigger) => { await p.click('#' + trigger); await p.waitForFunction(() => Ext.ComponentQuery.query('container[cls~=champ-periode-panneau]').some((x) => x.isVisible()), null, { timeout: 5000 }); };
    const params = (r) => { const u = new URL(r.url()); const corps = new URLSearchParams(r.request().postData() || ''); return [u.searchParams.get('dtStart') || corps.get('dtStart'), u.searchParams.get('dtEnd') || corps.get('dtEnd')]; };
    /* deux clics dans le calendrier ouvert : debut puis fin */
    const cliquerJour = async (d) => {
      const id = await p.evaluate((t) => { const pan = Ext.ComponentQuery.query('container[cls~=champ-periode-panneau]').find((x) => x.isVisible());
        const cal = pan && pan.down('#calendrier'); if (!cal) { return null; }
        let cible = null; cal.cells.each((c) => { const a = c.dom.firstChild; const v = a && a.dateValue; if (v && new Date(v).toDateString() === new Date(t).toDateString()) { cible = a; } });
        if (!cible) { return null; } cible.id = cible.id || 'e2e-jour-' + Math.random().toString(36).slice(2); return cible.id; }, d.getTime());
      if (!id) { throw new Error('jour absent du calendrier : ' + D(d)); }
      await p.click('#' + id);
    };
    const raccourci = async (motif, trigger, nom, d1, d2) => {
      const [rep] = await Promise.all([p.waitForResponse((r) => motif.test(r.url()) && !!params(r)[0], { timeout: 90000 }).catch(() => null),
        (async () => {
          await ouvrirCalendrier(trigger);
          if (nom === 'calendrier') { await cliquerJour(d1); await p.waitForTimeout(200); await cliquerJour(d2); } else { await p.locator('.champ-periode-panneau:visible .x-btn', { hasText: nom }).first().click(); }
        })()]);
      await p.waitForTimeout(600);
      return rep;
    };

    /* A. balance : les onglets */
    ok('Menu « Balance vente caisse » trouvé', await ouvrir('balancesalecahs', 'Balance Vente/Caisse'));
    for (const O of ONGLETS) {
      const id = await p.evaluate((t) => { const tp = Ext.ComponentQuery.query('balancesalecahs tabpanel')[0]; const dec = (h) => { const e = document.createElement('textarea'); e.innerHTML = h; return e.value; }; const it = tp.items.items.find((x) => dec(x.title) === t); return it ? it.tab.getEl().dom.id : null; }, O.titre);
      if (!id) { ok(O.titre + ' : onglet trouvé', false); continue; }
      await p.click('#' + id);
      await p.waitForTimeout(1500);
      const fin = 'balancesalecahs #dtEnd' + O.s, debut = 'balancesalecahs #dtStart' + O.s;
      let e0 = await etat(fin, debut);
      if (O.s === 'Analyse') {
        /* grille : la place libre va aux colonnes de chiffres (avant : a la seule colonne « Période »), 14 px, taux en
           12 px, rien de tronque ; a 1280x600 et sur grand ecran (1920x1080) */
        await p.waitForFunction(() => { const g = Ext.ComponentQuery.query('balancesalecahs #grilleAnalyse')[0]; return g && !g.getStore().isLoading(); }, null, { timeout: 60000 });
        for (const [l, h] of [[1280, 600], [1920, 1080]]) {
          await p.setViewportSize({ width: l, height: h });
          await p.waitForTimeout(1200);
          const g = await p.evaluate(() => { const g = Ext.ComponentQuery.query('balancesalecahs #grilleAnalyse')[0], v = g.getView().el.dom;
            const cols = g.headerCt.getGridColumns().filter((c) => !c.hidden), somme = cols.reduce((t, c) => t + c.getWidth(), 0);
            const periode = cols[0].getWidth(), montants = cols.slice(1).map((c) => c.getWidth());
            const cellules = [...v.querySelectorAll('.x-grid-cell-inner')], chiffres = cellules.filter((x) => /\d/.test(x.textContent) && !x.closest('.cellule-periode'));
            const tronques = cellules.filter((x) => x.textContent.trim() && x.scrollWidth > x.clientWidth + 1).map((x) => x.textContent.trim().slice(0, 30));
            const evo = v.querySelector('.evolution');
            return { lignes: g.getStore().getCount(), vue: v.clientWidth, somme, periode, plusEtroit: Math.min.apply(null, montants), nb: montants.length,
              police: chiffres[0] ? getComputedStyle(chiffres[0]).fontSize : null, taux: evo ? getComputedStyle(evo).fontSize : null, tronques: tronques.length, exemples: tronques.slice(0, 4) }; });
          const part = (g.vue - g.periode) / g.nb;
          ok(`Analyse ${l}×${h} : toute la largeur, partagée entre les colonnes de chiffres (Période ${g.periode} px, chiffres ≥ ${g.plusEtroit} px, part égale ${Math.round(part)} px)`,
            g.somme >= g.vue - 22 && g.somme <= g.vue + 2 && g.periode <= 260 && g.plusEtroit >= Math.min(90, part - 60), JSON.stringify(g));
          ok(`Analyse ${l}×${h} : chiffres en 14 px, taux d'évolution en 12 px`, g.police === '14px' && (g.taux === null || g.taux === '12px'), g.police + ' / ' + g.taux);
          ok(`Analyse ${l}×${h} : aucune valeur tronquée (${g.lignes} ligne(s))`, g.lignes > 0 && g.tronques === 0, JSON.stringify(g.exemples));
        }
        await p.setViewportSize({ width: 1280, height: 600 });
        await p.waitForTimeout(800);
      }
      if (O.libre) {
        /* le serveur ne lit les dates qu'en « Période libre » : le champ n'apparait qu'avec elle */
        ok(`${O.titre} : à l'ouverture (3 dernières semaines), ni champ période ni Du / Au`, e0.existe && !e0.visible && e0.dMasque && e0.fMasque, JSON.stringify(e0));
        const combo = 'balancesalecahs #typePeriode' + (O.s === 'Analyse' ? '' : O.s);
        await Promise.all([p.waitForResponse((r) => /api\/v1\/balance\/balancesalecash/.test(r.url()), { timeout: 20000 }).catch(() => null), V.choisir(p, combo, 'Période libre')]);
        await p.waitForTimeout(1500);
        e0 = await etat(fin, debut);
      }
      ok(`${O.titre} : un seul champ « ${O.libelle} » visible${O.libre ? ' en « Période libre »' : ''}, Du et Au masqués`, e0.existe && e0.visible && e0.dMasque && e0.fMasque && e0.libelle === O.libelle, JSON.stringify(e0));
      if (!e0.existe || !e0.visible) { continue; }
      for (const [nom, a, z] of O.choix) {
        const rep = await raccourci(/api\/v1\/balance\/balancesalecash/, e0.trigger, nom, a, z);
        const e = await etat(fin, debut), pr = rep ? params(rep) : [];
        const corps = rep ? await rep.json().catch(() => ({})) : {};
        const u = rep ? new URL(rep.url()) : null, type = u ? u.searchParams.get('typePeriode') : null;
        /* le suivi du panier envoie les bornes des tranches calculees : elles restent dans la periode choisie */
        const dates = O.s === 'Panier' ? pr[0] >= D(a) && pr[1] <= D(z) && pr[0] <= pr[1] : pr[0] === D(a) && pr[1] === D(z);
        ok(`${O.titre} : « ${nom} » lance la recherche ; champ = Du/Au = requête (${D(a)} → ${D(z)}${O.libre ? ', période libre' : ''}), réponse sans erreur`,
          rep && rep.status() === 200 && corps.success !== false && e.du === D(a) && e.au === D(z) && dates && (!O.libre || O.s === 'Panier' || type === 'LIBRE'),
          JSON.stringify({ du: e.du, au: e.au, pr, type, http: rep && rep.status(), url: rep && rep.url().slice(0, 160) }));
      }
      if (O.libre) {
        const combo = 'balancesalecahs #typePeriode' + (O.s === 'Analyse' ? '' : O.s);
        await Promise.all([p.waitForResponse((r) => /api\/v1\/balance\/balancesalecash/.test(r.url()), { timeout: 20000 }).catch(() => null), V.choisir(p, combo, '3 dernières semaines')]);
        await p.waitForTimeout(1200);
        const e = await etat(fin, debut);
        ok(`${O.titre} : retour à « 3 dernières semaines » : le champ période disparaît`, !e.visible && e.dMasque && e.fMasque, JSON.stringify(e));
      }
    }

    /* B. CA par emplacement et famille */
    await ouvrir('cazonegeomanager', 'CA par emplacement et famille');
    const finZ = 'cazonegeomanager #dtEnd', debutZ = 'cazonegeomanager #dtStart';
    let z = await etat(finZ, debutZ);
    ok('CA zone : à l\'ouverture (3 dernières semaines), ni champ période ni Du / Au', z.existe && !z.visible && z.dMasque && z.fMasque, JSON.stringify(z));
    await V.choisir(p, 'cazonegeomanager #typePeriode', 'Période libre');
    await p.waitForTimeout(800);
    z = await etat(finZ, debutZ);
    ok('CA zone : « Période libre » montre le seul champ « Du / Au », Du et Au restent masqués', z.visible && z.dMasque && z.fMasque && z.libelle === 'Du / Au', JSON.stringify(z));
    const rep = z.trigger ? await raccourci(/api\/v1\/ca-zone-geo\?/, z.trigger, 'Hier') : null;
    const pr = rep ? params(rep) : [];
    z = await etat(finZ, debutZ);
    ok('CA zone : « Hier » lance la recherche ; champ = Du/Au = requête, réponse sans erreur', rep && rep.status() === 200 && z.du === D(HIER) && z.au === D(HIER) && pr[0] === D(HIER) && pr[1] === D(HIER),
      JSON.stringify({ du: z.du, au: z.au, pr, http: rep && rep.status() }));
    const autre = await p.evaluate(() => { const c = Ext.ComponentQuery.query('cazonegeomanager #typePeriode')[0]; const r = c.getStore().getRange().find((x) => x.get('id') !== 'LIBRE'); return r.get('libelle'); });
    await V.choisir(p, 'cazonegeomanager #typePeriode', autre);
    await p.waitForTimeout(800);
    z = await etat(finZ, debutZ);
    ok(`CA zone : retour à « ${autre} » : le champ période disparaît`, !z.visible && z.dMasque && z.fMasque, JSON.stringify(z));

    ok('Aucune fenêtre surgissante', await p.evaluate(() => !Ext.ComponentQuery.query('messagebox').some((m) => m.isVisible())));
    ok('Aucune erreur JavaScript', err.length === 0, err.join(' | '));
  } catch (x) {
    ok('Parcours sans exception', false, x.stack);
  } finally {
    await b.close();
  }
  const n = res.filter((x) => !x.c).length;
  console.log('\n' + (res.length - n) + '/' + res.length + (n ? ' ECHEC' : ' OK'));
  process.exit(n ? 1 : 0);
})();
