/* global Ext */

/*
 * PRODUITS PAR CODE GEO (plan d'octobre, section 6) : ou ranger, ou trouver. Code geo du rayon et de la reserve,
 * stocks, colisage ; tries par code geo. Filtres : emplacement, debut du code geo (rayon / reserve), produits sans code
 * geo, en stock, recherche. Export Excel (toutes les lignes du filtre) et impression PDF dans l'onglet. Lecture seule.
 */
Ext.define('testextjs.view.stockmanagement.codegeo.ProduitsCodeGeoManager', {
    extend: 'Ext.grid.Panel',
    xtype: 'produitscodegeo',
    id: 'produitscodegeoID',
    title: 'Produits par code géo',
    frame: true,
    width: '98%',
    height: 620,

    initComponent: function () {
        var me = this;
        var store = Ext.create('Ext.data.Store', {
            fields: ['id', 'cip', 'libelle', 'emplacement', 'codeGeo', 'codeGeoReserve',
                {name: 'stockRayon', type: 'int'}, {name: 'stockReserve', type: 'int'}, 'colisage'],
            pageSize: 25,
            autoLoad: false,
            proxy: {type: 'ajax', url: '../api/v1/produits-code-geo', reader: {type: 'json', root: 'data', totalProperty: 'total'}}
        });
        store.on('beforeload', function (st) {
            Ext.apply(st.getProxy().extraParams, me.filtres());
        });
        /* plan du 29/11, point 6 : un bouton d'inventaire arme ne vaut que pour le resultat sur lequel il a ete arme */
        store.on('load', function () {
            me.desarmerInventaire();
        });
        var rayons = Ext.create('Ext.data.Store', {
            fields: ['id', 'libelle'], pageSize: 9999, autoLoad: true,
            proxy: {type: 'ajax', url: '../api/v1/common/rayons', reader: {type: 'json', root: 'data', totalProperty: 'total'}}
        });
        var surEntree = {specialkey: function (f, e) {
                if (e.getKey() === e.ENTER) {
                    me.rechercher();
                }
            }};
        Ext.apply(me, {
            store: store,
            columns: [
                {text: 'Code géo rayon', dataIndex: 'codeGeo', width: 120, renderer: function (v) {
                        return v ? '<b>' + Ext.String.htmlEncode(v) + '</b>' : '<span style="color:#9aa8b6">—</span>';
                    }},
                {text: 'Code géo réserve', dataIndex: 'codeGeoReserve', width: 120, renderer: function (v) {
                        return v ? Ext.String.htmlEncode(v) : '<span style="color:#9aa8b6">—</span>';
                    }},
                {text: 'Emplacement', dataIndex: 'emplacement', width: 150},
                {text: 'CIP', dataIndex: 'cip', width: 90},
                {text: 'Produit', dataIndex: 'libelle', flex: 1},
                {text: 'Stock rayon', dataIndex: 'stockRayon', width: 90, align: 'right'},
                {text: 'Stock réserve', dataIndex: 'stockReserve', width: 95, align: 'right'},
                {text: 'Colisage', dataIndex: 'colisage', width: 80, align: 'right', renderer: function (v) {
                        return v ? v : '<span style="color:#9aa8b6">—</span>';
                    }}
            ],
            dockedItems: [{
                    /* demande du 29/11 : filtres, tri et inventaire sur UNE ligne, a 1280 px compris (invites courtes,
                       Excel et Imprimer en icones) ; sur un ecran plus etroit, ce qui ne tient pas passe dans le menu
                       « >> » de la barre, jamais cache */
                    xtype: 'toolbar', dock: 'top', itemId: 'barreFiltres', enableOverflow: true, items: [
                        {xtype: 'combobox', itemId: 'zone', width: 125, emptyText: 'Emplacement', store: rayons, queryMode: 'local',
                            displayField: 'libelle', valueField: 'id', editable: true, forceSelection: true,
                            listeners: {select: function () {
                                    me.rechercher();
                                }}},
                        {xtype: 'textfield', itemId: 'codeGeo', width: 100, emptyText: 'Géo rayon…', listeners: surEntree},
                        {xtype: 'textfield', itemId: 'codeGeoReserve', width: 110, emptyText: 'Géo réserve…', listeners: surEntree},
                        {xtype: 'combobox', itemId: 'sansCode', width: 145, editable: false, queryMode: 'local', displayField: 'l', valueField: 'v', value: '',
                            store: Ext.create('Ext.data.Store', {fields: ['v', 'l'], data: [{v: '', l: 'Tous les produits'},
                                    {v: 'RAYON', l: 'Sans code géo rayon'}, {v: 'RESERVE', l: 'Sans code géo réserve'}]}),
                            listeners: {select: function () {
                                    me.rechercher();
                                }}},
                        {xtype: 'checkbox', itemId: 'enStock', boxLabel: 'En stock', listeners: {change: function () {
                                    me.rechercher();
                                }}},
                        {xtype: 'textfield', itemId: 'query', width: 105, emptyText: 'Produit, CIP…', listeners: surEntree},
                        {itemId: 'btnRechercher', iconCls: 'searchicon', tooltip: 'Rechercher (ou Entrée dans un champ)', handler: function () {
                                me.rechercher();
                            }},
                        /* plan du 29/11, point 6 : ordre de la liste ; demande du 29/11 : les deux codes geo (rayon et reserve) */
                        {xtype: 'combobox', itemId: 'tri', fieldLabel: 'Tri', labelWidth: 18, width: 158, editable: false,
                            queryMode: 'local', displayField: 'l', valueField: 'v', value: 'GEO',
                            store: Ext.create('Ext.data.Store', {fields: ['v', 'l'], data: [{v: 'GEO', l: 'Code géo rayon'},
                                    {v: 'GEO_RESERVE', l: 'Code géo réserve'}, {v: 'EMPLACEMENT', l: 'Emplacement'},
                                    {v: 'NOM', l: 'Nom du produit'}]}),
                            listeners: {select: function () {
                                    me.rechercher();
                                }}},
                        '->',
                        {text: 'Créer un inventaire', itemId: 'btnInventaire', icon: 'resources/images/icons/fam/add.png',
                            tooltip: 'Créer un inventaire avec tous les produits du résultat (filtres compris)', handler: function (b) {
                                me.creerInventaire(b);
                            }},
                        {itemId: 'btnExcel', iconCls: 'export_excel_icon', tooltip: 'Exporter en Excel', handler: function () {
                                window.location = '../api/v1/produits-code-geo/excel?' + Ext.Object.toQueryString(me.filtres());
                            }},
                        {itemId: 'btnImprimer', iconCls: 'printable', tooltip: 'Imprimer (PDF)', handler: function () {
                                window.open('../api/v1/produits-code-geo/pdf?' + Ext.Object.toQueryString(me.filtres()));
                            }}
                    ]
                }],
            bbar: {xtype: 'pagingtoolbar', store: store, displayInfo: true}
        });
        me.callParent(arguments);
        me.on('afterrender', function () {
            store.loadPage(1);
        });
    },

    filtres: function () {
        var me = this, v = function (id) {
            var c = me.down('#' + id);
            return c ? c.getValue() : null;
        };
        return {zoneId: v('zone') || '', codeGeo: v('codeGeo') || '', codeGeoReserve: v('codeGeoReserve') || '',
            sansCode: v('sansCode') || '', enStock: !!v('enStock'), query: v('query') || '', tri: v('tri') || 'GEO'};
    },

    /**
     * Plan du 29/11, point 6 : inventaire de TOUS les produits du resultat (pas seulement la page). Confirmation dans
     * le bouton : 1er clic = « Confirmer : N produit(s) », 2e clic dans les 5 s = creation.
     */
    creerInventaire: function (b) {
        var me = this, total = me.getStore().getTotalCount();
        var dire = function (texte) {
            me.desarmerInventaire();
            b.setText(texte);
            me.minuteurInventaire = setTimeout(function () {
                me.desarmerInventaire();
            }, 4000);
        };
        if (!b.inventaireArme) {
            if (!total) {
                dire('Aucun produit dans le résultat');
                return;
            }
            me.desarmerInventaire();
            b.inventaireArme = true;
            b.addCls('psv-arme');
            b.setText('Confirmer : ' + total + ' produit(s)'); /* court : le bouton arme reste dans la barre a 1280 px */
            me.minuteurInventaire = setTimeout(function () {
                me.desarmerInventaire();
            }, 5000);
            return;
        }
        clearTimeout(me.minuteurInventaire);
        b.inventaireArme = false;
        b.removeCls('psv-arme');
        b.disable();
        b.setText('Création…');
        Ext.Ajax.request({
            url: '../api/v1/produits-code-geo/inventaire?' + Ext.Object.toQueryString(me.filtres()),
            method: 'POST',
            timeout: 600000,
            success: function (response) {
                b.enable();
                var r = Ext.JSON.decode(response.responseText, true);
                dire(r && r.success ? 'Inventaire créé : ' + (r.count || 0) + ' produit(s)'
                        : ((r && (r.msg || r.message)) || 'Création de l\'inventaire refusée'));
            },
            failure: function () {
                b.enable();
                dire('Échec : aucun inventaire créé');
            }
        });
    },

    desarmerInventaire: function () {
        var b = this.down('#btnInventaire');
        clearTimeout(this.minuteurInventaire);
        if (!b || b.isDestroyed) {
            return;
        }
        b.inventaireArme = false;
        b.removeCls('psv-arme');
        b.setText('Créer un inventaire');
    },

    rechercher: function () {
        this.getStore().loadPage(1);
    }
});
