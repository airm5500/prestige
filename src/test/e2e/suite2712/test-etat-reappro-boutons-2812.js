/* 28/12, point 1 : L'ETAT DE REAPPRO PAR SON VRAI BOUTON, ecran « Etat de contrôle Achats ».
 *
 * Lecture seule. Menu, periode et numero de bon saisis au clavier, « Rechercher », puis l'imprimante de la ligne.
 * Cas : deux bons clos de MEME NUMERO chez deux grossistes (l'ancienne page cherchait par numero et ne trouvait plus
 * rien), et un bon au numero unique. Pour chacun : la feuille ouverte est celle de CE bon (reference, montants HT et
 * TTC, chaque code produit, total de boites).
 */
const { execFileSync } = require('child_process');
const fs = require('fs');
const A = require('../audits/commun');
const { ok, q } = A;
const { ouvrirMenu, cliquer, saisir } = require('../outils/vues');
const { fichierEdition } = require('../support/editions');
const nb = (v) => String(v).replace(/\B(?=(\d{3})+(?!\d))/g, '[ .,]?');
const fr = (d) => d.split('-').reverse().join('/');
const CLOS = "FROM t_bon_livraison b JOIN t_order o ON o.lg_ORDER_ID = b.lg_ORDER_ID WHERE b.str_STATUT = 'is_Closed' AND b.lg_USER_ID IS NOT NULL AND EXISTS (SELECT 1 FROM t_bon_livraison_detail d WHERE d.lg_BON_LIVRAISON_ID = b.lg_BON_LIVRAISON_ID)";
(async () => {
  const double = q('SELECT b.str_REF_LIVRAISON ' + CLOS + ' GROUP BY b.str_REF_LIVRAISON HAVING COUNT(DISTINCT o.lg_GROSSISTE_ID) = 2 AND COUNT(*) = 2 ORDER BY MAX(b.dt_CREATED) DESC LIMIT 1');
  const seul = q('SELECT b.str_REF_LIVRAISON ' + CLOS + " AND b.str_REF_LIVRAISON REGEXP '^[A-Za-z0-9-]{6,}$' GROUP BY b.str_REF_LIVRAISON HAVING COUNT(*) = 1 ORDER BY MAX(b.dt_CREATED) DESC LIMIT 1");
  ok('Précondition : un numéro porté par deux grossistes et un numéro unique', double && seul, double + ' / ' + seul);
  const { b, p, erreurs } = await A.connecter();
  try {
    const demandes = [], reponses = [];
    /* la reponse recue par l'onglet ouvert, jamais une seconde demande */
    p.context().on('response', (r) => { if (/ws_generate_pdf|editions\/entree-stock/.test(r.url())) { demandes.push(r.url()); reponses.push({ s: r.status(), u: r.headers().location || r.url() }); } });
    await ouvrirMenu(p, 'GESTION DES COMMANDES', 'Etat de contrôle Achats');
    const E = 'etatscontrolemanager';
    await p.waitForFunction((e) => Ext.ComponentQuery.query(e).some((g) => g.isVisible(true)) && Ext.getCmp('datedebut'), E, { timeout: 60000 });
    for (const ref of [double, seul]) {
      const bons = q("SELECT CONCAT_WS('|', b.lg_BON_LIVRAISON_ID, b.int_MHT, b.int_HTTC, DATE(LEAST(b.dt_CREATED, b.dt_DATE_LIVRAISON)), DATE(GREATEST(b.dt_CREATED, b.dt_UPDATED, b.dt_DATE_LIVRAISON))) " + CLOS + " AND b.str_REF_LIVRAISON = '" + ref + "'").split(/\r?\n/).map((l) => l.split('|'));
      await saisir(p, '#datedebut', fr(bons.map((x) => x[3]).sort()[0]));
      await saisir(p, '#datefin', fr(bons.map((x) => x[4]).sort().pop()));
      await saisir(p, '#rechecher', ref);
      await cliquer(p, E + ' button[text=Rechercher]');
      await p.waitForFunction(([e, ids]) => { const s = Ext.ComponentQuery.query(e)[0].getStore(); return !s.isLoading() && ids.every((i) => s.findExact('lgBONLIVRAISONID', i) >= 0); }, [E, bons.map((x) => x[0])], { timeout: 60000 });
      for (const [id, ht, ttc] of bons) {
        const nom = 'Bon ' + ref + ' (HT ' + ht + ')';
        const img = await p.evaluate(([e, i]) => { const g = Ext.ComponentQuery.query(e)[0], n = g.getView().getNode(g.getStore().findExact('lgBONLIVRAISONID', i)); n.scrollIntoView();
          const x = n.querySelector('img[data-qtip="Edition des entrees de reapprovisionnement"]'); x.id = Ext.id(); return x.id; }, [E, id]);
        for (const [choix, tri] of [['Imprimer par emplacement', ''], ['Imprimer par ordre alphabétique', '?tri=alphabetique']]) {
        demandes.length = 0; reponses.length = 0;
        await p.click('#' + img);
        const item = p.locator('.x-menu-item-text:visible', { hasText: choix });
        await item.waitFor({ timeout: 10000 });
        const boite = await item.boundingBox(), vue = p.viewportSize();
        ok(nom + ' : « ' + choix + ' » proposé, entier à l\'écran', boite.x >= 0 && boite.x + boite.width <= vue.width && boite.y + boite.height <= vue.height && await p.locator('.x-menu-item-text:visible').count() === 2, JSON.stringify(boite));
        const onglet = p.waitForEvent('popup', { timeout: 20000 });
        await item.click(); const o = await onglet;
        for (let i = 0; i < 100 && !demandes.length; i++) { await p.waitForTimeout(100); }
        const r = reponses[0];
        await o.close().catch(() => {});
        const f = /\.pdf$/.test(r.u) ? fichierEdition(r.u) : '';
        ok(nom + ' : ' + choix + ' : la feuille s\'ouvre', demandes[0].endsWith('editions/entree-stock/' + id + tri) && f && fs.existsSync(f), demandes[0].split('/prestige')[1] + ' ' + r.s);
        if (!f || !fs.existsSync(f)) { continue; }
        const L = q("SELECT CONCAT_WS('|', f.int_CIP, d.int_QTE_RECUE) FROM t_bon_livraison_detail d JOIN t_famille f ON f.lg_FAMILLE_ID = d.lg_FAMILLE_ID WHERE d.lg_BON_LIVRAISON_ID = '" + id + "'").split(/\r?\n/).map((l) => l.split('|'));
        const t = execFileSync('pdftotext', ['-enc', 'UTF-8', '-raw', f, '-'], { encoding: 'utf8', maxBuffer: 1 << 26 }).replace(/[\u00a0\u202f]/g, ' ').split(/\r?\n/).map((x) => { const m = x.split(' '), c = (v) => L.some((l) => l[0] === v); return c(m[0]) ? 'CIP ' + x : c(m[1]) ? 'CIP ' + m[1] + ' ' + m.slice(2).join(' ') : x; }).join('\n');
        /* quantites imprimees, lues et additionnees : recu + UG de chaque ligne */
        const boites = tri ? t.split(/^CIP (?!Produit)/m).slice(1).reduce((s, x) => { const m = x.replace(/\s+/g, ' ').match(/ \d+ \/ (\d+)(?: (\d+))? -?\d+ \/ -?\d+ /); return s + (m ? Number(m[1]) + Number(m[2] || 0) : 0); }, 0) : [...t.matchAll(/([\d ]+) boîte\(s\)/g)].reduce((s, x) => s + Number(x[1].replace(/\D/g, '')), 0);
        ok(nom + ' : ' + choix + ' : référence, HT, TTC, ' + L.length + ' code(s) produit et boîtes = base', t.includes(ref) && [ht, ttc].every((v) => new RegExp('(^|\\s)' + nb(v) + '(\\s|$)', 'm').test(t))
          && L.every((l) => t.includes('CIP ' + l[0])) && (t.match(/CIP \d/g) || []).length === L.length && boites === L.reduce((s, l) => s + Number(l[1]), 0), boites + ' boîtes');
        }
      }
    }
    ok('Aucune erreur JavaScript', !erreurs.length, erreurs.slice(0, 3).join(' | '));
  } catch (e) { ok('Parcours sans exception', false, e.stack); } finally { await b.close(); process.exit(A.bilan() ? 1 : 0); }
})();
