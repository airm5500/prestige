/* global Ext */

/*
 * Plan du 17/12, point 9 : menu « Prix de vente non reportés » (GESTION DES COMMANDES). À l'entrée en stock d'un BL, la
 * fiche ne prend le prix de vente du BL que s'il a été modifié dans la commande, ou s'il est plus haut sur une ligne qui
 * n'est pas « tableau ». Les autres lignes dont le prix diffère sont tracées (prix BL plus bas, écart de 30, produit
 * tableau) et listées ici, par jour d'entrée. Période unique Du / Au ; recherche (produit, n° de BL, grossiste) ;
 * impression et export sur les mêmes critères. L'état démarre à la mise en service (pas de reprise, réponse Q10).
 */
Ext.define('testextjs.view.commandemanagement.PrixNonReportes', {
    extend: 'Ext.panel.Panel',
    xtype: 'prixnonreportes',
    title: 'Prix de vente non reportés',
    requires: ['testextjs.view.commun.ChampPeriode'],
    layout: 'fit',

    initComponent: function () {
        var me = this, aujourdhui = new Date(), enc = Ext.String.htmlEncode;
        var nombre = function (v) {
            return String(Math.round(Number(v) || 0)).replace(/\B(?=(\d{3})+(?!\d))/g, ' ');
        };
        var store = Ext.create('Ext.data.Store', {
            fields: ['jour', 'date', 'refBl', 'grossiste', 'cip', 'nom', {name: 'prixBl', type: 'int'},
                {name: 'prixFiche', type: 'int'}, {name: 'ecart', type: 'int'}, 'motif', 'libelleMotif', 'utilisateur'],
            groupField: 'jour',
            proxy: {type: 'ajax', url: '../api/v1/prix-non-reportes', reader: {type: 'json', root: 'data'}},
            autoLoad: false,
            listeners: {
                load: function (s) {
                    var brut = s.getProxy().getReader().rawData || {};
                    if (brut.success === false) {
                        me.dire(brut.msg || 'Lecture refusée.', true);
                        return;
                    }
                    var parMotif = brut.parMotif || {}, detail = [];
                    Ext.Object.each(parMotif, function (k, n) {
                        var r = s.findRecord('motif', k);
                        detail.push(n + ' ' + (r ? r.get('libelleMotif') : k).toLowerCase());
                    });
                    me.dire((brut.total || 0) + ' ligne' + ((brut.total || 0) > 1 ? 's' : '')
                            + (detail.length ? ' : ' + detail.join(', ') : ''), false);
                }
            }
        });
        me.items = [{
                xtype: 'grid', itemId: 'grille', store: store,
                emptyText: 'Aucun prix de vente non reporté sur la période.',
                features: [{ftype: 'grouping', collapsible: false, groupHeaderTpl: [
                            '{name:this.jour} — {rows.length} ligne{[values.rows.length > 1 ? "s" : ""]}',
                            {jour: function (v) {
                                    var d = Ext.Date.parse(v, 'Y-m-d');
                                    return d ? Ext.Date.format(d, 'd/m/Y') : v;
                                }}]}],
                columns: [
                    {text: 'Entrée', dataIndex: 'date', width: 70, renderer: function (v) {
                            return enc(String(v || '').slice(11));
                        }},
                    {text: 'N° BL', dataIndex: 'refBl', width: 120, renderer: enc},
                    {text: 'Grossiste', dataIndex: 'grossiste', width: 140, renderer: enc},
                    {text: 'CIP', dataIndex: 'cip', width: 95, renderer: enc},
                    {text: 'Produit', dataIndex: 'nom', flex: 1, minWidth: 200, renderer: enc},
                    {text: 'Prix BL', dataIndex: 'prixBl', width: 80, align: 'right', renderer: nombre},
                    {text: 'Prix fiche', dataIndex: 'prixFiche', width: 80, align: 'right', renderer: nombre},
                    {text: 'Écart', dataIndex: 'ecart', width: 70, align: 'right', renderer: function (v) {
                            return (v > 0 ? '+' : v < 0 ? '−' : '') + nombre(Math.abs(v));
                        }},
                    {text: 'Motif', dataIndex: 'libelleMotif', width: 150, renderer: enc},
                    {text: 'Par', dataIndex: 'utilisateur', width: 130, renderer: enc}
                ]
            }];
        me.dockedItems = [{xtype: 'toolbar', dock: 'top', items: [
                    {xtype: 'datefield', itemId: 'du', fieldLabel: 'Du', labelWidth: 22, width: 135, format: 'd/m/Y',
                        value: Ext.Date.getFirstDateOfMonth(aujourdhui), maxValue: aujourdhui},
                    {xtype: 'datefield', itemId: 'au', fieldLabel: 'au', labelWidth: 20, width: 133, format: 'd/m/Y',
                        value: aujourdhui, maxValue: aujourdhui,
                        plugins: [{ptype: 'champperiode', debut: 'du', declencher: 'btnRechercher', libelle: 'Période',
                                largeur: 230}]},
                    {xtype: 'textfield', itemId: 'recherche', emptyText: 'Produit, CIP, n° de BL, grossiste', width: 240,
                        enableKeyEvents: true, listeners: {specialkey: function (f, e) {
                                if (e.getKey() === e.ENTER) {
                                    me.recharger();
                                }
                            }}},
                    {xtype: 'button', itemId: 'btnRechercher', text: 'Rechercher', iconCls: 'fa fa-search',
                        handler: function () {
                            me.recharger();
                        }},
                    {xtype: 'tbseparator'},
                    {xtype: 'button', itemId: 'btnImprimer', text: 'Imprimer', iconCls: 'ic7 ic7-imprimer',
                        tooltip: 'Édition PDF, regroupée par jour (mêmes critères que la liste)',
                        handler: function () {
                            var c = me.criteres();
                            if (c) {
                                window.open('../api/v1/prix-non-reportes/pdf?' + Ext.Object.toQueryString(c));
                            }
                        }},
                    {xtype: 'button', itemId: 'btnExporter', text: 'Exporter', tooltip: 'Fichier CSV (mêmes critères que la liste)',
                        handler: function () {
                            var c = me.criteres();
                            if (c) {
                                window.location = '../api/v1/prix-non-reportes/csv?' + Ext.Object.toQueryString(c);
                            }
                        }},
                    '->', {xtype: 'component', itemId: 'message', html: ''}
                ]}];
        me.callParent(arguments);
        me.on('afterrender', me.recharger, me, {single: true});
    },

    dire: function (texte, erreur) {
        this.down('#message').update(texte ? '<span style="color:' + (erreur ? '#b91c1c' : '#1a3d6d') + '">'
                + Ext.String.htmlEncode(texte) + '</span>' : '');
    },

    /** Critères de la liste, de l'impression et de l'export ; null (et message) si la période est incomplète. */
    criteres: function () {
        var me = this, du = me.down('#du').getValue(), au = me.down('#au').getValue();
        if (!du || !au) {
            me.dire('Choisissez une période (Du et Au).', true);
            return null;
        }
        return {du: Ext.Date.format(du, 'Y-m-d'), au: Ext.Date.format(au, 'Y-m-d'),
            query: Ext.String.trim(me.down('#recherche').getValue() || '')};
    },

    recharger: function () {
        var me = this, c = me.criteres(), s = me.down('#grille').getStore();
        if (!c) {
            return;
        }
        s.getProxy().extraParams = c;
        s.load();
    }
});
