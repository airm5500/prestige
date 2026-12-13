/* global Ext */

/*
 * Plan du 19/11 : menu « BFR » (ANALYSE DE GESTION). Besoin en fonds de roulement, lecture seule :
 *   stock valorisé (achat) + créances clients (différés, factures tiers payant non réglées, parts tiers payant non
 *   facturées) − dettes fournisseurs (« À régler » depuis la date de départ du suivi) ; en jours de CA HT sur 360 j.
 * Mêmes chiffres que la carte du tableau de bord (une seule route serveur : ../api/v1/bfr).
 * 13/12 : premier onglet « Analyse », explication terre à terre (BFR, valeurs utilisées, calcul, résultat, limites),
 * construite à partir de la même réponse que la synthèse.
 */
Ext.define('testextjs.view.analyse.Bfr', {
    extend: 'Ext.panel.Panel',
    xtype: 'bfr',
    layout: {type: 'vbox', align: 'stretch'},
    bodyPadding: 10,
    autoScroll: true,

    statics: {
        /** Montant à l'écran (séparateur de milliers « . », comme les autres écrans). */
        fmt: function (v) {
            return Ext.util.Format.number(Number(v) || 0, '0,000');
        },
        jours: function (o) {
            return o.joursCalculable ? Ext.util.Format.number(o.jours, '0,000.0') + ' j' : 'non calculable (CA HT nul)';
        },
        /** Ligne du tableau de synthèse ; cle : repère pour les tests (data-bfr). */
        ligne: function (libelle, montant, cle, note, fort) {
            var F = testextjs.view.analyse.Bfr;
            return '<tr' + (fort ? ' style="font-weight:bold;border-top:1px solid #cbd5e1"' : '') + '><td style="padding:3px 10px 3px 0">' + libelle
                    + (note ? ' <span style="color:#64748b;font-weight:normal">(' + note + ')</span>' : '') + '</td>'
                    + '<td style="text-align:right;padding:3px 0" data-bfr="' + cle + '">' + F.fmt(montant) + '</td></tr>';
        },
        /** Synthèse en HTML (menu et carte la partagent). */
        synthese: function (o) {
            var F = testextjs.view.analyse.Bfr, c = o.creances, d = o.dettes, s = o.stock;
            var actif = '<table style="width:100%;border-collapse:collapse">'
                    + F.ligne('Stock valorisé (achat)', s.total, 'stock', 'rayon ' + F.fmt(s.rayon) + ' · réserve ' + F.fmt(s.reserve))
                    + F.ligne('Différés clients', c.differes, 'differes')
                    + F.ligne('Factures tiers payant non réglées', c.factures, 'factures', c.nombreFactures + ' facture(s)')
                    + F.ligne('Parts tiers payant non facturées', c.parts, 'parts', c.nombreParts + ' part(s)')
                    + F.ligne('Autres créances', 0, 'autresCreances', c.autresLibelle)
                    + F.ligne('Créances clients', c.total, 'creances', null, true)
                    + '</table>';
            var passif = '<table style="width:100%;border-collapse:collapse">'
                    + F.ligne('Dettes fournisseurs (À régler)', d.fournisseurs, 'fournisseurs', d.nombreBl + ' BL')
                    + F.ligne('Dettes fiscales et sociales', 0, 'fiscales', d.nonSuivi)
                    + F.ligne('Autres dettes', 0, 'autresDettes', d.nonSuivi)
                    + F.ligne('Dettes', d.total, 'dettes', null, true)
                    + '</table>';
            return '<div style="display:flex;gap:24px;flex-wrap:wrap">'
                    + '<div style="flex:1;min-width:320px"><div style="font-weight:bold;margin-bottom:4px">Actif circulant</div>' + actif + '</div>'
                    + '<div style="flex:1;min-width:320px"><div style="font-weight:bold;margin-bottom:4px">Passif circulant</div>' + passif + '</div>'
                    + '<div style="flex:1;min-width:260px;background:#f1f5f9;border-radius:6px;padding:10px">'
                    + '<div style="color:#475569">BFR = stock + créances − dettes</div>'
                    + '<div style="font-size:22px;font-weight:bold;margin:4px 0" data-bfr="bfr">' + F.fmt(o.bfr) + '</div>'
                    + '<div>soit <b data-bfr="jours">' + F.jours(o) + '</b> de CA HT</div>'
                    + '<div style="color:#475569;margin-top:4px">CA HT du ' + o.caDebut + ' au ' + o.caFin + ' (' + o.baseJours + ' j) : <span data-bfr="caHt">' + F.fmt(o.caHt) + '</span></div>'
                    + '</div></div>'
                    + '<div style="margin-top:8px;color:#475569" data-bfr="mention">' + Ext.String.htmlEncode(o.mention) + '. Calcul du ' + o.date + '.</div>';
        },

        /** Plus grosse ligne d'un détail (organisme ou grossiste), ou null. */
        plusGros: function (l) {
            var m = null;
            Ext.Array.each(l || [], function (x) {
                if (!m || (Number(x.montant) || 0) > (Number(m.montant) || 0)) {
                    m = x;
                }
            });
            return m;
        },

        /**
         * 13/12 : chiffres de l'onglet « Analyse », tirés de la même réponse que la synthèse (aucun autre calcul serveur).
         * Créances = différés + factures + parts ; BFR = stock + créances − dettes ; CA HT par jour = CA HT / 360 ;
         * argent avancé = stock + créances, réparti en parts entières dont la somme fait 100.
         */
        analyseChiffres: function (o) {
            var F = testextjs.view.analyse.Bfr, s = o.stock || {}, c = o.creances || {}, d = o.dettes || {}, det = o.detail || {};
            var n = function (v) {
                var x = Number(v);
                return isFinite(x) ? Math.round(x) : 0;
            };
            var stock = n(s.total), differes = n(c.differes), factures = n(c.factures), parts = n(c.parts), dettes = n(d.total), caHt = n(o.caHt);
            var creances = differes + factures + parts, bfr = stock + creances - dettes, avance = stock + creances;
            /* répartition en % seulement si stock et créances sont positifs ou nuls (sinon un pourcentage n'a pas de sens) */
            var repartition = avance > 0 && stock >= 0 && creances >= 0;
            var partStock = repartition ? Math.round(stock * 100 / avance) : null;
            return {
                stock: stock, rayon: n(s.rayon), reserve: n(s.reserve), differes: differes, factures: factures, parts: parts,
                creances: creances, dettes: dettes, bfr: bfr, caHt: caHt, calculable: caHt > 0,
                caJour: caHt > 0 ? Math.round(caHt / (o.baseJours || 360)) : 0,
                avance: avance, partStock: partStock, partCreances: repartition ? 100 - partStock : null,
                couverture: avance > 0 ? Math.round(dettes * 100 / avance) : null,
                sens: bfr > 0 ? 'positif' : (bfr < 0 ? 'negatif' : 'nul'),
                topFacture: F.plusGros(det.factures), topPart: F.plusGros(det.parts), topGrossiste: F.plusGros(det.grossistes)
            };
        },

        /** 13/12 : onglet « Analyse » en HTML, explication terre à terre (data-bfr-analyse : repères pour les tests). */
        analyse: function (o) {
            var F = testextjs.view.analyse.Bfr, k = F.analyseChiffres(o), c = o.creances || {}, d = o.dettes || {};
            /* jours venus du serveur : affichés seulement s'ils sont un nombre fini */
            var jt = F.jours({joursCalculable: !!o.joursCalculable && isFinite(Number(o.jours)) && o.jours !== null, jours: Number(o.jours)});
            var e = Ext.String.htmlEncode;
            var v = function (cle, montant) {
                return '<b data-bfr-analyse="' + cle + '" style="white-space:nowrap">' + F.fmt(montant) + ' F</b>';
            };
            var h3 = function (t) {
                return '<h3 style="font-size:15px;font-weight:bold;margin:16px 0 6px 0;color:#0f172a">' + t + '</h3>';
            };
            var td = 'style="padding:4px 10px 4px 0;vertical-align:top;border-bottom:1px solid #e2e8f0"';
            var tdD = 'style="padding:4px 10px 4px 0;vertical-align:top;border-bottom:1px solid #e2e8f0;text-align:right;white-space:nowrap"';
            var tdOu = 'style="padding:4px 10px 4px 0;vertical-align:top;border-bottom:1px solid #e2e8f0;color:#475569"';
            var depart = o.depart ? e(o.depart) : 'la date de départ du suivi (non renseignée)';
            var ligne = function (nom, cle, montant, quoi, ou) {
                return '<tr><td ' + td + '><b>' + nom + '</b></td><td ' + tdD + '>' + v(cle, montant) + '</td><td ' + td + '>' + quoi + '</td><td ' + tdOu + '>' + ou + '</td></tr>';
            };
            var calc = function (signe, nom, cle, montant, fort) {
                return '<tr' + (fort ? ' style="font-weight:bold;border-top:2px solid #94a3b8"' : '') + '><td style="padding:3px 8px 3px 0;width:18px">' + signe + '</td><td style="padding:3px 16px 3px 0">' + nom
                        + '</td><td style="padding:3px 0;text-align:right">' + v(cle, montant) + '</td></tr>';
            };
            var top = function (libelle, x, cle) {
                return x ? '<li>' + libelle + ' : ' + e(String(x.organisme || x.grossiste || '')) + ', ' + v(cle, x.montant) + '.</li>' : '';
            };
            var html = '<div style="max-width:1100px;line-height:1.5;font-size:13px;color:#1e293b">';

            html += h3('Le BFR, c\'est quoi ?')
                    + '<p style="margin:0 0 6px 0">Le besoin en fonds de roulement (BFR), c\'est <b>l\'argent que la pharmacie a déjà sorti et qui n\'est pas encore rentré</b>.</p>'
                    + '<ul style="margin:0 0 6px 18px;padding:0;list-style:disc">'
                    + '<li>Elle a acheté des produits qui sont encore en rayon ou en réserve : c\'est le <b>stock</b>.</li>'
                    + '<li>Elle a vendu à des clients qui n\'ont pas encore payé (différés), et à des assurés dont l\'organisme (tiers payant) n\'a pas encore réglé sa part : ce sont les <b>créances</b>.</li>'
                    + '<li>En face, les grossistes lui ont livré des produits qu\'elle ne leur a pas encore payés : ce sont les <b>dettes fournisseurs</b>. Cet argent-là, ce sont les grossistes qui l\'avancent.</li>'
                    + '</ul>'
                    + '<p style="margin:0">Donc <b>BFR = stock + créances − dettes</b>. Plus il est grand, plus la pharmacie doit avoir d\'argent en caisse ou à la banque pour fonctionner.</p>';

            html += h3('Les valeurs utilisées')
                    + '<table style="border-collapse:collapse;width:100%"><tr style="color:#475569"><td ' + td + '>Valeur</td><td ' + tdD + '>Montant</td><td ' + td + '>Ce que c\'est</td><td ' + td + '>Où la retrouver</td></tr>'
                    + ligne('Stock', 'stock', k.stock, 'Les boîtes en stock, chacune comptée au prix d\'achat de sa fiche : rayon ' + v('rayon', k.rayon) + ', réserve ' + v('reserve', k.reserve) + '.', 'GESTION DU STOCK › Valorisation du stock')
                    + ligne('Différés clients', 'differes', k.differes, 'Ce que les clients doivent encore sur leurs achats à crédit.', 'FACTURATION › Gestion des différés, onglet « Solde » (Relevé des différés, solde global)')
                    + ligne('Factures tiers payant non réglées', 'factures', k.factures, (c.nombreFactures || 0) + ' facture(s) tiers payant avec un reste à payer (paiements partiels compris : seul le reste compte).', 'Onglet « Factures tiers payant non réglées »')
                    + ligne('Parts tiers payant non facturées', 'parts', k.parts, (c.nombreParts || 0) + ' part(s) d\'organisme sur des ventes terminées, pas encore mises sur une facture.', 'Onglet « Parts tiers payant non facturées »')
                    + ligne('Créances (total)', 'creances', k.creances, 'Différés + factures non réglées + parts non facturées : tout ce que les clients et les organismes doivent encore.', 'Synthèse ci-dessus, « Créances clients »')
                    + ligne('Dettes fournisseurs', 'dettes', k.dettes, (d.nombreBl || 0) + ' BL reçu(s) depuis le ' + depart + ' avec un reste à payer (règlements partiels compris : seul le reste dû compte).', 'Règlements fournisseurs, « À régler » ; onglet « Dettes fournisseurs par grossiste »')
                    + ligne('CA HT des ' + (o.baseJours || 360) + ' derniers jours', 'caHt', k.caHt, 'Les ventes hors taxes du ' + e(String(o.caDebut || '')) + ' au ' + e(String(o.caFin || '')) + (k.calculable ? ', soit environ ' + v('caJour', k.caJour) + ' par jour' : '') + ' ; il sert à exprimer le BFR en jours de ventes.', 'ANALYSE DE GESTION › Marge sur produits (Analyse des marges, même période)')
                    + '</table>';

            html += h3('Le calcul, pas à pas')
                    + '<table style="border-collapse:collapse">'
                    + calc('', 'Stock', 'calcStock', k.stock)
                    + calc('+', 'Créances (différés + factures + parts)', 'calcCreances', k.creances)
                    + calc('−', 'Dettes fournisseurs', 'calcDettes', k.dettes)
                    + calc('=', 'BFR', 'calcBfr', k.bfr, true)
                    + '</table>'
                    + (k.calculable
                            ? '<p style="margin:8px 0 0 0">En jours de ventes : CA HT ÷ ' + (o.baseJours || 360) + ' = ' + v('calcCaJour', k.caJour) + ' de ventes hors taxes par jour en moyenne. BFR ÷ CA HT × ' + (o.baseJours || 360) + ' : ' + v('calcBfrJours', k.bfr) + ' ÷ ' + F.fmt(k.caHt) + ' × ' + (o.baseJours || 360)
                            + ' = <b data-bfr-analyse="jours">' + jt + '</b>.</p>'
                            : '<p style="margin:8px 0 0 0">Le CA HT de la période est nul ou négatif : le BFR ne peut pas être exprimé en jours (<b data-bfr-analyse="jours">' + jt + '</b>).</p>');

            html += h3('Ce que dit le résultat')
                    + '<p style="margin:0 0 6px 0">Le BFR est de ' + v('bfr', k.bfr) + '.</p>';
            if (k.sens === 'positif') {
                html += '<p style="margin:0 0 6px 0" data-sens="positif">Dans ce que Prestige suit, la pharmacie a ' + v('resultatBfr', k.bfr) + ' bloqués dans son stock et chez ses clients et organismes, que les grossistes ne financent pas. '
                        + (k.calculable ? 'C\'est l\'équivalent de <b data-bfr-analyse="resultatJours">' + jt + '</b> de ventes hors taxes : c\'est l\'argent qu\'il faut avoir de côté pour tourner.'
                                : 'Il ne peut pas être exprimé en jours (<b data-bfr-analyse="resultatJours">' + jt + '</b>).') + '</p>';
            } else if (k.sens === 'negatif') {
                html += '<p style="margin:0 0 6px 0" data-sens="negatif">Dans ce que Prestige suit, les dettes fournisseurs dépassent le stock et les créances de ' + v('resultatBfr', -k.bfr)
                        + ' : ce sont les grossistes qui financent le stock et les créances. Cela ne dit rien des autres dépenses (salaires, impôts, loyer), qui ne sont pas comptées ici ('
                        + '<b data-bfr-analyse="resultatJours">' + jt + '</b>).</p>';
            } else {
                html += '<p style="margin:0 0 6px 0" data-sens="nul">Dans ce que Prestige suit, le stock et les créances sont exactement couverts par les dettes fournisseurs : la pharmacie n\'avance rien (<b data-bfr-analyse="resultatJours">' + jt + '</b>).</p>';
            }
            html += '<ul style="margin:0 0 6px 18px;padding:0;list-style:disc">';
            if (k.partStock !== null) {
                html += '<li>Sur les ' + v('avance', k.avance) + ' avancés (stock + créances), le stock pèse <b data-bfr-analyse="partStock">' + k.partStock + ' %</b> et les créances <b data-bfr-analyse="partCreances">'
                        + k.partCreances + ' %</b>.</li>';
            }
            if (k.avance > 0) {
                html += '<li>Les dettes fournisseurs en couvrent <b data-bfr-analyse="couverture">' + k.couverture + ' %</b>.</li>';
            }
            html += top('L\'organisme qui doit le plus en factures non réglées', k.topFacture, 'topFactureMontant')
                    + top('L\'organisme qui a le plus de parts non facturées', k.topPart, 'topPartMontant')
                    + top('Le grossiste à qui la pharmacie doit le plus', k.topGrossiste, 'topGrossisteMontant')
                    + '</ul>'
                    + '<p style="margin:0">Ce qui fait baisser le BFR : moins de stock qui dort, des organismes et des clients qui paient plus vite, des délais de paiement plus longs chez les grossistes. Envoyer une facture tiers payant ne le change pas à lui seul (la part passe de « non facturée » à « facture non réglée ») : c\'est le paiement qui le fait baisser, et facturer tôt aide à être payé tôt. Ce qui le fait monter : l\'inverse.</p>';

            html += h3('Les limites de ce chiffre')
                    + '<ul style="margin:0 0 6px 18px;padding:0;list-style:disc">'
                    + '<li>Les dettes fournisseurs ne sont comptées qu\'à partir du ' + depart + ' : un BL plus ancien encore à payer n\'y est pas, et le vrai BFR serait alors plus bas.</li>'
                    + '<li>Les dettes fiscales et sociales (TVA, impôts, salaires, cotisations) et les autres dettes ou créances ne sont pas suivies dans Prestige : elles comptent pour 0.</li>'
                    + '<li>Le stock est compté au prix d\'achat actuel de chaque fiche, pas au prix payé à chaque livraison.</li>'
                    + '</ul>'
                    + '<p style="margin:0;color:#475569" data-bfr-analyse-fin="1">Calcul du ' + e(String(o.date || '')) + ' ; le bouton « Actualiser » le refait avec les chiffres du moment.</p>';
            return html + '</div>';
        }
    },

    initComponent: function () {
        var me = this;
        var grille = function (id, titre, colonne) {
            return {xtype: 'gridpanel', itemId: id, title: titre, height: 300, columnLines: true,
                store: Ext.create('Ext.data.Store', {fields: [colonne, {name: 'nombre', type: 'int'}, {name: 'montant', type: 'number'}], data: []}),
                columns: [
                    {text: colonne === 'grossiste' ? 'Grossiste' : 'Organisme', dataIndex: colonne, flex: 1},
                    {text: colonne === 'grossiste' ? 'BL' : 'Nombre', dataIndex: 'nombre', width: 90, align: 'right'},
                    {text: 'Montant', dataIndex: 'montant', width: 140, align: 'right', renderer: testextjs.view.analyse.Bfr.fmt}
                ]};
        };
        me.tbar = [{xtype: 'tbtext', itemId: 'bfrTitre', text: '<b>Besoin en fonds de roulement</b>'}, '->',
            {xtype: 'button', itemId: 'bfrActualiser', text: 'Actualiser', iconCls: 'refresh', handler: function () {
                    me.charger();
                }}];
        me.items = [
            {xtype: 'component', itemId: 'bfrResume', html: '<div style="color:#64748b">Calcul en cours…</div>', margin: '0 0 10 0'},
            {xtype: 'tabpanel', itemId: 'bfrDetail', plain: true, flex: 1, minHeight: 340, items: [
                    /* 13/12 : explication terre à terre du BFR, des valeurs utilisées et du résultat */
                    {xtype: 'panel', itemId: 'bfrAnalyse', title: 'Analyse', autoScroll: true, bodyPadding: '4 12 12 12', border: false,
                        html: '<div style="color:#64748b">Calcul en cours…</div>'},
                    grille('bfrFactures', 'Factures tiers payant non réglées', 'organisme'),
                    grille('bfrParts', 'Parts tiers payant non facturées', 'organisme'),
                    grille('bfrGrossistes', 'Dettes fournisseurs par grossiste', 'grossiste')
                ]}
        ];
        me.callParent(arguments);
        me.on('afterrender', me.charger, me, {single: true});
    },

    charger: function () {
        var me = this, resume = me.down('#bfrResume');
        resume.update('<div style="color:#64748b">Calcul en cours…</div>');
        me.down('#bfrAnalyse').update('<div style="color:#64748b">Calcul en cours…</div>');
        me.chargement = true;
        Ext.Ajax.request({
            url: '../api/v1/bfr', method: 'GET', timeout: 240000,
            success: function (r) {
                var o = Ext.decode(r.responseText, true) || {};
                me.chargement = false;
                if (!o.success) {
                    resume.update('<div style="color:#b91c1c">' + Ext.String.htmlEncode(o.msg || 'Le BFR n\'a pas pu être calculé.') + '</div>');
                    me.down('#bfrAnalyse').update('');
                    return;
                }
                me.donnees = o;
                resume.update(testextjs.view.analyse.Bfr.synthese(o));
                me.down('#bfrAnalyse').update(testextjs.view.analyse.Bfr.analyse(o));
                me.down('#bfrFactures').getStore().loadData(o.detail.factures || []);
                me.down('#bfrParts').getStore().loadData(o.detail.parts || []);
                me.down('#bfrGrossistes').getStore().loadData(o.detail.grossistes || []);
            },
            failure: function () {
                me.chargement = false;
                resume.update('<div style="color:#b91c1c">Le BFR n\'a pas pu être calculé.</div>');
                me.down('#bfrAnalyse').update('');
            }
        });
    }
});
