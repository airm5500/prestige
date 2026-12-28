/* global Ext */

var url_services_data_etatstock_first = '../webservices/stockmanagement/stock/ws_data.jsp';
var url_services_transaction_etatstock = '../webservices/stockmanagement/stock/ws_transaction.jsp?mode=';
var url_services_data_zonegeo = '../webservices/configmanagement/zonegeographique/ws_data.jsp';
var url_services_data_grossiste = '../webservices/configmanagement/grossiste/ws_data.jsp';
var url_services_data_dci = '../webservices/configmanagement/dci/ws_data.jsp';
var url_services_data_famille_article = '../webservices/configmanagement/famillearticle/ws_data.jsp';
// REST dedie a cet ecran (memes formats JSON et memes regles metier que les JSP)
var url_rest_etat_stock = '../api/v1/etat-stock';
var url_services_rest_etat_stock = '../api/v1/etat-stock/';
var Me;
function amountformat(val) {
    return Ext.util.Format.number(val, '0,000.');
}
Ext.define('testextjs.view.stockmanagement.etatstock.EtatStockManager', {
    extend: 'Ext.grid.Panel',
    xtype: 'etatstock',
    id: 'etatstockID',
    requires: [
        'Ext.selection.CellModel',
        'Ext.grid.*',
        'Ext.window.Window',
        'Ext.data.*',
        'Ext.util.*',
        'Ext.form.*',
        'Ext.JSON.*',
        'testextjs.model.FacturationClientTierspayant',
        'Ext.ux.ProgressBarPager'/*,
         'Ext.ux.grid.Printer'*/

    ],
    title: 'Etat de stock',

    frame: true,
    initComponent: function () {

        Me = this;
        var itemsPerPage = 20;
        // alert("itemsPerPage "+itemsPerPage);

        var store = new Ext.data.Store({
            model: 'testextjs.model.FamilleStock',
            pageSize: itemsPerPage,
            autoLoad: false,
            proxy: {
                type: 'ajax',
                url: url_rest_etat_stock,
                reader: {
                    type: 'json',
                    root: 'results',
                    totalProperty: 'total'
                },
                timeout: 180000
            }

        });

        var store_zonegeo = new Ext.data.Store({
            model: 'testextjs.model.ZoneGeographique',
            pageSize: itemsPerPage,
            autoLoad: false,
            proxy: {
                type: 'ajax',
                url: '../api/v1/zones-geographiques',
                reader: {
                    type: 'json',
                    root: 'results',
                    totalProperty: 'total'
                }
            }

        });
        var store_grossiste = new Ext.data.Store({
            model: 'testextjs.model.Grossiste',
            pageSize: 999,
            autoLoad: false,
            proxy: {
                type: 'ajax',
                  url: '../api/v1/grossiste/all',
                reader: {
                    type: 'json',
                    root: 'results',
                    totalProperty: 'total'
                }
            }

        });
        var store_dci = new Ext.data.Store({
            model: 'testextjs.model.Dci',
            pageSize: itemsPerPage,
            autoLoad: false,
            proxy: {
                type: 'ajax',
                url: '../api/v1/common/dcis',
                reader: {
                    type: 'json',
                    root: 'results',
                    totalProperty: 'total'
                }
            }

        });
        var store_famille_article = new Ext.data.Store({
            model: 'testextjs.model.FamilleArticle',
            pageSize: itemsPerPage,
            autoLoad: false,
            proxy: {
                type: 'ajax',
                url: '../api/v1/common/famille-articles',
                reader: {
                    type: 'json',
                    root: 'results',
                    totalProperty: 'total'
                }
            }

        });
        var zonestore = new Ext.data.Store({
            model: 'testextjs.model.ZoneGeographique',
            pageSize: 10,
            autoLoad: false,
            proxy: {
                type: 'ajax',
                url: url_services_rest_etat_stock + 'zones',
                reader: {
                    type: 'json',
                    root: 'data',
                    totalProperty: 'total'
                }
            }

        });


        var store_type = new Ext.data.Store({
            fields: ['str_TYPE_TRANSACTION', 'str_desc'],
            data: [{str_TYPE_TRANSACTION: 'LESS', str_desc: 'Inferieur a'}, {str_TYPE_TRANSACTION: 'MORE', str_desc: 'Superieur a'}, {str_TYPE_TRANSACTION: 'EQUAL', str_desc: 'Egal a'},
                {str_TYPE_TRANSACTION: 'LESSOREQUAL', str_desc: 'Inferieur ou egal a'},
                {str_TYPE_TRANSACTION: 'MOREOREQUAL', str_desc: 'Superieur ou egal a'}/*,{str_TYPE_TRANSACTION: 'SEUIL', str_desc: 'Seuil atteint'}*/]
        });


        this.cellEditing = new Ext.grid.plugin.CellEditing({
            clicksToEdit: 1
        });
        Ext.apply(this, {
            width: '98%',
            height: 580,
            plugins: [this.cellEditing],
            store: store,
            id: 'GridEtatStockID',
            columns: [{
                    header: 'lg_FAMILLE_ID',
                    dataIndex: 'lg_FAMILLE_ID',
                    hidden: true,
                    flex: 1
                }, {
                    header: 'CIP',
                    dataIndex: 'int_CIP',
                    flex: 0.6
                },
                {
                    header: 'Designation',
                    dataIndex: 'str_NAME',
                    flex: 2


                },

                {
                    header: 'TVA',
                    dataIndex: 'str_CODE_TVA',
                    align: 'right',
                    flex: 0.5

                }

                , {
                    header: 'Fournisseur',
                    dataIndex: 'lg_GROSSISTE_ID',
                    flex: 1.5
                }, {
                    header: 'Seuil reappro',
                    dataIndex: 'int_STOCK_REAPROVISONEMENT',
                    flex: 0.7
                }, {
                    header: 'Prix.Vente TTC',
                    dataIndex: 'int_PRICE',
                    renderer: amountformat,
                    align: 'right',
                    flex: 1
                }, {
                    header: 'Prix.Achat HT',
                    dataIndex: 'int_NUMBER_ENTREE',
                    renderer: amountformat,
                    align: 'right',
                    flex: 1
                }, {
                    header: 'Code Emplacement',
                    dataIndex: 'CODEEMPLACEMENT',
                    flex: 1.5,
                    editor: {
                        xtype: 'combobox',
                        allowBlank: true,
//                        selectOnFocus: true,
                        store: zonestore,
                        valueField: 'str_CODE',
                        displayField: 'str_CODE',
                        pageSize: 10,
                        typeAhead: true,
                        minChars: 2,

                        queryMode: 'remote',

                        enableKeyEvents: true,
                        listeners: {
                            select: function (field) {
                                /* if (e.getKey() === e.ENTER) {*/

                                var grid = Ext.getCmp('GridEtatStockID');
                                var record = grid.getSelectionModel().getSelection();

                                Ext.Ajax.request({
                                    url: url_services_rest_etat_stock + 'update-zone',
                                    method: 'POST',
                                    params: {
                                        lg_FAMILLE_ID: record[0].get("lg_FAMILLE_ID"),
                                        CODEEMPLACEMENT: field.getValue()

                                    },
                                    success: function (response)
                                    {
                                        var obj = Ext.decode(response.responseText);

                                        if (obj.status === 1) {
                                            Ext.MessageBox.alert('Modification de la ligne ' + '[' + record[0].get("int_CIP") + ']', 'Modification effectu&eacute;e avec succ&egrave;s');
//                            
                                        } else {

                                            Ext.MessageBox.alert('Modification de la ligne ' + '[' + record[0].get("int_CIP") + ']', "Erreur de modification");
                                        }


                                    },
                                    failure: function (response)
                                    {

                                    }
                                });

                            }
                        }

                    }

                }, {
                    // Anciennement « Stock » : c'etait deja le stock du rayon, le libelle le dit
                    // maintenant puisque la reserve figure a cote.
                    header: 'Stock rayon',
                    dataIndex: 'int_NUMBER',
                    align: 'right',
                    flex: 0.5,
                    renderer: function (v, m, r) {
                        return r.data.afficherStock ? v : '';
                    }
                }, {
                    header: 'Stock réserve',
                    dataIndex: 'int_NUMBER_RESERVE',
                    align: 'right',
                    flex: 0.5,
                    renderer: function (v, m, r) {
                        return r.data.afficherStock ? v : '';
                    }
                }, {
                    header: 'Stock total',
                    dataIndex: 'int_NUMBER_TOTAL',
                    align: 'right',
                    flex: 0.5,
                    renderer: function (v, m, r) {
                        return r.data.afficherStock ? '<b>' + v + '</b>' : '';
                    }
                }],
            selModel: {
                selType: 'cellmodel'
            },

            /* 13/10 : filtres sur la 1re ligne, actions (impressions, inventaire, suggestion, exports) sur la 2e :
               sur une seule ligne, tout n'etait pas visible */
            dockedItems: [{
                    xtype: 'toolbar', dock: 'top', itemId: 'filtresEtatStock',
                    items: [{
                    /* plan du 14/12, point 3 : stock auquel s'applique le filtre (rayon par defaut, ou reserve des
                       produits geres en reserve) ; repris par la liste, les editions, les exports, l'inventaire et
                       la suggestion */
                    xtype: 'combobox',
                    itemId: 'stockCible',
                    fieldLabel: 'Stock comparé',
                    labelWidth: 95,
                    width: 190,
                    editable: false,
                    forceSelection: true,
                    queryMode: 'local',
                    store: Ext.create('Ext.data.Store', {fields: ['code', 'libelle'],
                        data: [{code: 'RAYON', libelle: 'Rayon'}, {code: 'RESERVE', libelle: 'Réserve'}]}),
                    valueField: 'code',
                    displayField: 'libelle',
                    value: 'RAYON',
                    listeners: {
                        select: function () {
                            Me.onRechClick();
                        }
                    }
                }, '-', {
                    xtype: 'combobox',
                    name: 'str_TYPE_TRANSACTION',
                    margins: '0 0 0 10',
                    id: 'str_TYPE_TRANSACTION',
                    store: store_type,
                    valueField: 'str_TYPE_TRANSACTION',
                    displayField: 'str_desc',
                    typeAhead: true,
                    flex: 1,
                    queryMode: 'local',
//                    flex: 1,
                    emptyText: 'Filtre stock...',
                    listeners: {
                        select: function (cmp) {
                            Me.onRechClick();
                        }
                    }
                }, '-', {
                    xtype: 'textfield',
                    width: 80,
                    id: 'int_NUMBER',

                    emptyText: 'Qte.Stock',
                    enableKeyEvents: true,
                    listeners: {
                        specialKey: function (field, e, options) {
                            if (e.getKey() === e.ENTER) {
                                Me.onRechClick();
                            }
                        }
                    }


                }



                , '-', {
                    xtype: 'combobox',
                    name: 'lg_DCI_ID',
                    margins: '0 0 0 10',
                    id: 'lg_DCI_ID',
                    hidden: true,
                    store: store_dci,
                    valueField: 'lg_DCI_ID',
                    displayField: 'str_NAME',
                    typeAhead: true,
                    queryMode: 'remote',
                    flex: 1,
                    emptyText: 'Selectionner un DCI...',
                    listeners: {
                        select: function (cmp) {
                            Me.onRechClick();
                        }

                    }
                }, '-', {
                    xtype: 'combobox',
                    name: 'lg_FAMILLEARTICLE_ID',
                    margins: '0 0 0 10',
                    id: 'lg_FAMILLEARTICLE_ID',
                    store: store_famille_article,
                    valueField: 'lg_FAMILLEARTICLE_ID',
                    displayField: 'str_LIBELLE',
                    typeAhead: true,
                    pageSize: itemsPerPage,
                    queryMode: 'remote',
                    flex: 1,
                    emptyText: 'Selectionner famille article...',
                    listeners: {
                        select: function (cmp) {
                            Me.onRechClick();
                        }
                    }
                },
                {
                    xtype: 'combobox',
                    name: 'lg_ZONE_GEO_ID',
                    margins: '0 0 0 10',
                    id: 'lg_ZONE_GEO_ID',
                    store: store_zonegeo,
                    valueField: 'lg_ZONE_GEO_ID',
                    pageSize: itemsPerPage,
                    displayField: 'str_LIBELLEE',
                    typeAhead: true,
                    queryMode: 'remote',
                    flex: 1,
                    emptyText: 'Sélectionner zone geographique...',
                    listeners: {
                        select: function (cmp) {
                            Me.onRechClick();
                        }
                    }
                }, '-', {
                    xtype: 'combobox',
                    name: 'lg_GROSSISTE_ID',
                    margins: '0 0 0 10',
                    id: 'lg_GROSSISTE_ID',
                    store: store_grossiste,
                    //disabled: true,
                    valueField: 'lg_GROSSISTE_ID',
                    displayField: 'str_LIBELLE',
                    typeAhead: true,
                    queryMode: 'remote',
                    pageSize: 999,
                    flex: 1,
                    emptyText: 'Sélectionner fournisseur...',
                    listeners: {
                        select: function (cmp) {
                            Me.onRechClick();
                        }
                    }
                }, {
                    xtype: 'textfield',
                    id: 'rechecher',
                    name: 'facture',
                    emptyText: 'Rech',
                    listeners: {
                        'render': function (cmp) {
                            cmp.getEl().on('keypress', function (e) {
                                if (e.getKey() === e.ENTER) {
                                    Me.onRechClick();
                                }
                            });
                        }
                    }
                }, {
                    text: 'rechercher',
                    tooltip: 'rechercher',
                    scope: this,
                    iconCls: 'ventesearch',
                    handler: this.onRechClick
                }]
                }, {
                    xtype: 'toolbar', dock: 'top', itemId: 'actionsEtatStock',
                    items: [
                {
                    text: 'Imprimer',
                    tooltip: 'Imprimer',
                    iconCls: 'importicon',
                    with : 100,
                    scope: this,
                    handler: function () {
                        if (Me.stockMasque) {
                            window.open(url_services_rest_etat_stock + 'pdf-masque?' + Me.filtresQueryString());
                            return;
                        }
                        var val = Ext.getCmp('rechecher').getValue();
                        var lg_FAMILLEARTICLE_ID = "";
                        var lg_ZONE_GEO_ID = "";
                        var lg_GROSSISTE_ID = "";
                        var int_NUMBER = "", str_TYPE_TRANSACTION = "";
                        if (Ext.getCmp('str_TYPE_TRANSACTION').getValue() !== null) {
                            str_TYPE_TRANSACTION = Ext.getCmp('str_TYPE_TRANSACTION').getValue();
                        }
                        if (Ext.getCmp('int_NUMBER').getValue() !== null) {
                            int_NUMBER = Ext.getCmp('int_NUMBER').getValue();
                        }
                        if (Ext.getCmp('lg_GROSSISTE_ID').getValue() !== null) {
                            lg_GROSSISTE_ID = Ext.getCmp('lg_GROSSISTE_ID').getValue();
                        }
                        if (Ext.getCmp('lg_FAMILLEARTICLE_ID').getValue() !== null) {
                            lg_FAMILLEARTICLE_ID = Ext.getCmp('lg_FAMILLEARTICLE_ID').getValue();
                        }
                        if (Ext.getCmp('lg_ZONE_GEO_ID').getValue() !== null) {
                            lg_ZONE_GEO_ID = Ext.getCmp('lg_ZONE_GEO_ID').getValue();
                        }
                        if (Me.stockCible() === 'RESERVE') {
                            // l'edition historique ne connait que le rayon : la cible reserve imprime l'edition
                            // avec reserve, qui applique le meme filtre que la grille (plan du 14/12, point 3)
                            window.open('../api/v1/etat-stock/pdf-reserve?' + Me.filtresQueryString());
                            return;
                        }
                        var linkUrl = "../webservices/stockmanagement/stock/ws_etatstock_pdf.jsp?lg_FAMILLEARTICLE_ID=" + lg_FAMILLEARTICLE_ID + "&lg_GROSSISTE_ID=" + lg_GROSSISTE_ID + "&lg_ZONE_GEO_ID=" + lg_ZONE_GEO_ID + "&search_value=" + val + "&int_NUMBER=" + int_NUMBER + "&str_TYPE_TRANSACTION=" + str_TYPE_TRANSACTION;
                        window.open(linkUrl);
                    }
                }, {
                    // Seconde edition, a cote de l'edition historique qui n'est pas modifiee : celle-ci
                    // detaille le stock du rayon, celui de la reserve et le total, et valorise le total detenu.
                    text: 'Imprimer (réserve)',
                    tooltip: 'Imprimer en détaillant le stock du rayon, celui de la réserve et le total',
                    itemId: 'imprimerReserve',
                    iconCls: 'importicon',
                    scope: this,
                    handler: function () {
                        var valeur = function (id) {
                            var c = Ext.getCmp(id);
                            return (c && c.getValue() !== null) ? c.getValue() : '';
                        };
                        // PDF servi en flux : il s'ouvre une seule fois, dans l'onglet ouvert par le clic.
                        window.open('../api/v1/etat-stock/pdf-reserve?' + Ext.Object.toQueryString({
                            search_value: valeur('rechecher'),
                            str_TYPE_TRANSACTION: valeur('str_TYPE_TRANSACTION'),
                            lg_FAMILLEARTICLE_ID: valeur('lg_FAMILLEARTICLE_ID'),
                            lg_ZONE_GEO_ID: valeur('lg_ZONE_GEO_ID'),
                            lg_GROSSISTE_ID: valeur('lg_GROSSISTE_ID'),
                            int_NUMBER: valeur('int_NUMBER'),
                            stock_cible: Me.stockCible()
                        }));
                    }
                }, {
                    // 28/12, point 5 : le stock se masque a l'ecran et sur le PDF ; affiche a chaque ouverture
                    text: 'Masquer le stock',
                    tooltip: 'Afficher ou masquer le stock, dans la liste et sur le PDF',
                    itemId: 'basculeStock',
                    iconCls: 'fa fa-eye-slash',
                    enableToggle: true,
                    toggleHandler: function (bouton, masque) {
                        Me.masquerStock(bouton, masque);
                    }
                }, '-', {
                    text: 'Cr&eacute;er inventaire',
                    tooltip: 'Cr&eacute;er un inventaire avec le r&eacute;sultat de la recherche en cours',
                    iconCls: 'addicon',
                    scope: this,
                    handler: this.onCreerInventaireClick
                }, '-', {
                    text: 'Cr&eacute;er suggestion',
                    itemId: 'creerSuggestion',
                    tooltip: 'Cr&eacute;er une nouvelle suggestion manuelle avec le r&eacute;sultat de la recherche en cours',
                    iconCls: 'pills',
                    scope: this,
                    handler: this.onCreerSuggestionClick
                }, '-', {
                    text: 'CSV',
                    tooltip: 'Exporter le r&eacute;sultat de la recherche en cours en CSV',
                    iconCls: 'export_csv_icon',
                    scope: this,
                    handler: function () {
                        window.open(url_services_rest_etat_stock + 'export/csv?' + Me.filtresQueryString());
                    }
                }, '-', {
                    text: 'EXCEL',
                    tooltip: 'Exporter le r&eacute;sultat de la recherche en cours en Excel',
                    iconCls: 'xls',
                    scope: this,
                    handler: function () {
                        window.open(url_services_rest_etat_stock + 'export/excel?' + Me.filtresQueryString());
                    }
                }
                    ]
                }],
            bbar: {
                xtype: 'pagingtoolbar',
                store: store, // same store GridPanel is using
                dock: 'bottom',
                displayInfo: true,
                listeners: {
                    beforechange: function (page, currentPage) {
                        var myProxy = this.store.getProxy();
                        myProxy.params = {
                            search_value: '',
                            lg_FAMILLEARTICLE_ID: '',
                            lg_ZONE_GEO_ID: '',
                            lg_GROSSISTE_ID: '',
                            lg_DCI_ID: '',
                            int_NUMBER: '',
                            str_TYPE_TRANSACTION: '',
                            stock_cible: ''
                        };

                        var int_NUMBER = Ext.getCmp('int_NUMBER').getValue();
                        var str_TYPE_TRANSACTION = Ext.getCmp('str_TYPE_TRANSACTION').getValue();
                        var lg_DCI_ID = Ext.getCmp('lg_DCI_ID').getValue(),
                                lg_GROSSISTE_ID = Ext.getCmp('lg_GROSSISTE_ID').getValue(),
                                lg_FAMILLEARTICLE_ID = Ext.getCmp('lg_FAMILLEARTICLE_ID').getValue(),
                                lg_ZONE_GEO_ID = Ext.getCmp('lg_ZONE_GEO_ID').getValue(), search_value = Ext.getCmp('rechecher').getValue();
                        myProxy.setExtraParam('lg_FAMILLEARTICLE_ID', lg_FAMILLEARTICLE_ID);
                        myProxy.setExtraParam('lg_ZONE_GEO_ID', lg_ZONE_GEO_ID);
                        myProxy.setExtraParam('lg_DCI_ID', lg_DCI_ID);
                        myProxy.setExtraParam('lg_GROSSISTE_ID', lg_GROSSISTE_ID);
                        myProxy.setExtraParam('search_value', search_value);
                        myProxy.setExtraParam('int_NUMBER', int_NUMBER);
                        myProxy.setExtraParam('str_TYPE_TRANSACTION', str_TYPE_TRANSACTION);
                        myProxy.setExtraParam('stock_cible', Me.stockCible());

                    }

                }
            }
        });
        this.callParent();
        // stock deja cache par le parametre AFFICHER_STOCK : la bascule n'a rien a montrer
        store.on('load', function (st) {
            var b = Me.rendered && !Me.isDestroyed ? Me.down('#basculeStock') : null;
            if (b && st.getCount() > 0) {
                b.setVisible(st.getAt(0).data.afficherStock !== false);
            }
        });
        this.on('afterlayout', this.loadStore, this, {
            delay: 1,
            single: true
        });


    },
    onAssortClick: function (grid, rowIndex) {
        var rec = grid.getStore().getAt(rowIndex);
        new testextjs.view.stockmanagement.reserve.action.add({
            odatasource: rec.data,
            parentview: this,
            mode: "assort",
            titre: "Assort de l'article [" + rec.get('str_NAME') + "]"
        });
    },
    loadStore: function () {
        /* plan du 21/11, point 2 : ouvert depuis l'alerte « stock négatif » du tableau de bord, le filtre « Inferieur a 0 »
           est pose et la recherche lancee (avant : liste complete, filtre a refaire a la main) */
        if (this.odatasource && this.odatasource.stock === 'negatif') {
            Ext.getCmp('str_TYPE_TRANSACTION').setValue('LESS');
            Ext.getCmp('int_NUMBER').setValue('0');
            this.onRechClick();
            return;
        }
        this.getStore().load({
            callback: this.onStoreLoad
        });
    },
    onStoreLoad: function () {
    },
    onAddClick: function () {

        new testextjs.view.stockmanagement.etatstock.action.editjourvente({
            odatasource: "",
            parentview: this,
            mode: "update",
            titre: "MAJ Nbre.Jour Vente"
        });
    },
    onRemoveClick: function (grid, rowIndex) {
        PrestigeConfirmation.ligne('Message', 'confirmer la suppresssion', function () {
                        var rec = grid.getStore().getAt(rowIndex);
                        Ext.Ajax.request({
                            url: url_services_transaction_tierspayant + 'delete',
                            params: {
                                lg_TIERS_PAYANT_ID: rec.get('lg_TIERS_PAYANT_ID')
                            },
                            success: function (response)
                            {
                                var object = Ext.JSON.decode(response.responseText, false);
                                if (object.success === 0) {
                                    Ext.MessageBox.alert('Error Message', object.errors);
                                    return;
                                }
                                grid.getStore().reload();
                            },
                            failure: function (response)
                            {
                                // alert("non ok");
                                var object = Ext.JSON.decode(response.responseText, false);
                                //  alert(object);

                                console.log("Bug " + response.responseText);
                                Ext.MessageBox.alert('Error Message', response.responseText);
                            }
                        });
                        return;
                    });
    },
    onAddProductClick: function (grid, rowIndex) {
        var rec = grid.getStore().getAt(rowIndex);
        new testextjs.view.stockmanagement.etatstock.action.add({
            odatasource: rec.data,
            parentview: this,
            mode: "create",
            titre: "Ajout d'article [" + rec.get('str_NAME') + "]"
        });
    },
    onEditPhotoClick: function (grid, rowIndex) {
        var rec = grid.getStore().getAt(rowIndex);
        new testextjs.view.tierspayantmanagement.tierspayant.action.addPhoto({
            odatasource: rec.data,
            parentview: this,
            mode: "updatephoto",
            titre: "Modification photo Tiers Payant  [" + rec.get('str_NAME') + "]"
        });
    },
    onEditpwdClick: function (grid, rowIndex) {

    },
    /* Valeurs courantes des filtres de recherche (memes noms de parametres que la liste) */
    filtresCourants: function () {
        var valeur = function (id) {
            var cmp = Ext.getCmp(id);
            return (cmp && cmp.getValue() !== null) ? cmp.getValue() : "";
        };
        return {
            search_value: valeur('rechecher'),
            str_TYPE_TRANSACTION: valeur('str_TYPE_TRANSACTION'),
            lg_FAMILLEARTICLE_ID: valeur('lg_FAMILLEARTICLE_ID'),
            lg_ZONE_GEO_ID: valeur('lg_ZONE_GEO_ID'),
            lg_GROSSISTE_ID: valeur('lg_GROSSISTE_ID'),
            int_NUMBER: valeur('int_NUMBER'),
            stock_cible: this.stockCible()
        };
    },
    /* plan du 14/12, point 3 : stock compare choisi (RAYON par defaut) */
    stockCible: function () {
        var c = this.down('#stockCible');
        return c && c.getValue() ? c.getValue() : 'RAYON';
    },
    stockMasque: false,
    masquerStock: function (bouton, masque) {
        var me = this;
        me.stockMasque = masque;
        Ext.suspendLayouts();
        Ext.Array.each(me.query('gridcolumn'), function (c) {
            if (Ext.Array.contains(['int_NUMBER', 'int_NUMBER_RESERVE', 'int_NUMBER_TOTAL'], c.dataIndex)) {
                c.setVisible(!masque);
            }
        });
        me.down('#imprimerReserve').setVisible(!masque);
        bouton.setText(masque ? 'Afficher le stock' : 'Masquer le stock');
        bouton.setIconCls(masque ? 'fa fa-eye' : 'fa fa-eye-slash');
        Ext.resumeLayouts(true);
    },
    filtresQueryString: function () {
        return Ext.Object.toQueryString(this.filtresCourants());
    },
    onCreerInventaireClick: function () {
        var me = this;
        var total = me.getStore().getTotalCount();
        if (!total) {
            Ext.MessageBox.alert('Information', 'Aucun produit dans le r&eacute;sultat de la recherche.');
            return;
        }
        Ext.MessageBox.confirm('Message',
                'Cr&eacute;er un inventaire avec les <b>' + total + '</b> produit(s) du r&eacute;sultat de la recherche ?',
                function (btn) {
                    if (btn === 'yes') {
                        testextjs.app.getController('App').ShowWaitingProcess();
                        Ext.Ajax.request({
                            url: url_services_rest_etat_stock + 'create-inventaire',
                            method: 'POST',
                            timeout: 600000,
                            params: me.filtresCourants(),
                            success: function (response) {
                                testextjs.app.getController('App').StopWaitingProcess();
                                var object = Ext.JSON.decode(response.responseText, false);
                                Ext.MessageBox.alert(object.success == "0" ? 'Error Message' : 'Confirmation',
                                        object.errors);
                            },
                            failure: function (response) {
                                testextjs.app.getController('App').StopWaitingProcess();
                                console.log("Bug " + response.responseText);
                                Ext.MessageBox.alert('Error Message', response.responseText);
                            }
                        });
                    }
                });
    },
    onCreerSuggestionClick: function () {
        var me = this;
        var total = me.getStore().getTotalCount();
        if (!total) {
            Ext.MessageBox.alert('Information', 'Aucun produit dans le r&eacute;sultat de la recherche.');
            return;
        }
        Ext.MessageBox.confirm('Message',
                'Cr&eacute;er une nouvelle suggestion manuelle avec les <b>' + total
                + '</b> produit(s) du r&eacute;sultat de la recherche ?<br>(une suggestion par fournisseur, '
                + 'quantit&eacute;s modifiables ensuite dans Sugg&eacute;rer commande)',
                function (btn) {
                    if (btn === 'yes') {
                        testextjs.app.getController('App').ShowWaitingProcess();
                        Ext.Ajax.request({
                            url: url_services_rest_etat_stock + 'create-suggestion',
                            method: 'POST',
                            timeout: 600000,
                            params: me.filtresCourants(),
                            success: function (response) {
                                testextjs.app.getController('App').StopWaitingProcess();
                                var object = Ext.JSON.decode(response.responseText, false);
                                Ext.MessageBox.alert(object.success == "0" ? 'Error Message' : 'Confirmation',
                                        object.errors);
                            },
                            failure: function (response) {
                                testextjs.app.getController('App').StopWaitingProcess();
                                console.log("Bug " + response.responseText);
                                Ext.MessageBox.alert('Error Message', response.responseText);
                            }
                        });
                    }
                });
    },
    onRechClick: function () {
        var val = Ext.getCmp('rechecher');
        var lg_FAMILLEARTICLE_ID = "";
        var lg_ZONE_GEO_ID = "";
        var lg_GROSSISTE_ID = "";
        var lg_DCI_ID = "";
        var int_NUMBER = "";
        var str_TYPE_TRANSACTION = "";
        if (Ext.getCmp('str_TYPE_TRANSACTION').getValue() !== null) {
            str_TYPE_TRANSACTION = Ext.getCmp('str_TYPE_TRANSACTION').getValue();
        }
        if (Ext.getCmp('lg_DCI_ID').getValue() !== null) {
            lg_DCI_ID = Ext.getCmp('lg_DCI_ID').getValue();
        }
        if (Ext.getCmp('lg_GROSSISTE_ID').getValue() !== null) {
            lg_GROSSISTE_ID = Ext.getCmp('lg_GROSSISTE_ID').getValue();
        }
        if (Ext.getCmp('lg_FAMILLEARTICLE_ID').getValue() !== null) {
            lg_FAMILLEARTICLE_ID = Ext.getCmp('lg_FAMILLEARTICLE_ID').getValue();
        }
        if (Ext.getCmp('lg_ZONE_GEO_ID').getValue() !== null) {
            lg_ZONE_GEO_ID = Ext.getCmp('lg_ZONE_GEO_ID').getValue();
        }
        if (Ext.getCmp('int_NUMBER').getValue() !== null) {
            int_NUMBER = Ext.getCmp('int_NUMBER').getValue();
        }
        /* contre-verification Codex (14/12) : une nouvelle recherche repart de la page 1 (avant : page courante,
           grille vide avec un total positif quand le resultat tient sur moins de pages) */
        this.getStore().loadPage(1, {
            params: {
                search_value: val.getValue(),
                lg_FAMILLEARTICLE_ID: lg_FAMILLEARTICLE_ID,
                lg_ZONE_GEO_ID: lg_ZONE_GEO_ID,
                lg_GROSSISTE_ID: lg_GROSSISTE_ID,
                lg_DCI_ID: lg_DCI_ID,
                int_NUMBER: int_NUMBER,
                str_TYPE_TRANSACTION: str_TYPE_TRANSACTION,
                stock_cible: this.stockCible()
            }
        });

    }

});