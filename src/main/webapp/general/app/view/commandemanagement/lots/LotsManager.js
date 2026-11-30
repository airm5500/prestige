/* global Ext */

Ext.define('testextjs.view.commandemanagement.lots.LotsManager', {
    extend: 'Ext.panel.Panel',
    xtype: 'LotStockManager',
    id: 'LotStockManagerID',
    requires: [
        'testextjs.view.commandemanagement.lots.LotGrid',
        'testextjs.store.Lot'
       
   ],
    frame: true,
    title: 'Liste des Lots',
    width: '98%',
    height: 570,
    minHeight: 570,
    maxHeight: 800,
    cls: 'custompanel',
    autoScroll: true,
    layout: 'fit',
    items: [{
            xtype: 'lot-grid'

        }

    ],

    /** Demande du 29/11 : les filtres de la grille, tels que la liste les envoie (export, inventaire). */
    filtresLots: function () {
        return {
            dtStart: Ext.getCmp('dt_start_lot').getSubmitValue() || '',
            dtEnd: Ext.getCmp('dt_end_lot').getSubmitValue() || '',
            search_value: Ext.getCmp('rechlot').getValue() || '',
            origine: Ext.getCmp('origine_lot').getValue() || ''
        };
    },

    /** Demande du 29/11 : inventaire des produits des lots du resultat, confirme dans le bouton lui-meme. */
    creerInventaireLots: function (b) {
        var me = this, grille = Ext.getCmp('LotGrid'), total = grille ? grille.getStore().getTotalCount() : 0;
        var dire = function (texte) {
            b.setText(texte);
            clearTimeout(me.minuteurInventaire);
            me.minuteurInventaire = setTimeout(function () {
                me.desarmerInventaireLots();
            }, 4000);
        };
        if (!b.inventaireArme) {
            if (!total) {
                dire('Aucun lot dans le résultat');
                return;
            }
            b.inventaireArme = true;
            b.setText('Confirmer : ' + total + ' lot(s)'); /* court : le bouton arme reste dans la barre a 1280 px */
            clearTimeout(me.minuteurInventaire);
            me.minuteurInventaire = setTimeout(function () {
                me.desarmerInventaireLots();
            }, 5000);
            return;
        }
        clearTimeout(me.minuteurInventaire);
        b.inventaireArme = false;
        b.setDisabled(true);
        b.setText('Création en cours…');
        Ext.Ajax.request({
            method: 'POST',
            url: '../api/v1/lot/listlot/inventaire?' + Ext.Object.toQueryString(me.filtresLots()),
            success: function (reponse) {
                var r = Ext.decode(reponse.responseText, true);
                b.setDisabled(false);
                dire(r && r.success ? 'Inventaire créé : ' + (r.count || 0) + ' produit(s)'
                        : ((r && (r.msg || r.message)) || 'Création de l\'inventaire refusée'));
            },
            failure: function () {
                b.setDisabled(false);
                dire('Échec : aucun inventaire créé');
            }
        });
    },

    desarmerInventaireLots: function () {
        var b = this.down('#btnInventaireLots');
        clearTimeout(this.minuteurInventaire);
        if (!b || b.isDestroyed) {
            return;
        }
        b.inventaireArme = false;
        b.setDisabled(false);
        b.setText('Créer un inventaire');
    },

    initComponent: function () {
        var me = this;
        me.callParent(arguments);
        /* un bouton d'inventaire arme ne vaut que pour le resultat sur lequel il a ete arme */
        var grille = me.down('#LotGrid') || Ext.getCmp('LotGrid');
        if (grille) {
            me.mon(grille.getStore(), 'load', me.desarmerInventaireLots, me);
        }
    },

    dockedItems: [{
            xtype: 'toolbar',
            dock: 'top',
            /* demande du 29/11 : tout sur une ligne ; ce qui ne tient pas passe dans le menu « >> » */
            enableOverflow: true,
            items: [
                {
                    xtype: 'textfield',
                    id: 'rechlot',
                    width: 120,
                    emptyText: 'Recherche',
                    listeners: {
                        specialKey: function (field, e, Familletion) {
                            if (e.getKey() === e.ENTER) {
                                var grid = Ext.getCmp('LotGrid');
                                var dt_start_vente = Ext.getCmp('dt_start_lot').getSubmitValue();
                                var dt_end_vente = Ext.getCmp('dt_end_lot').getSubmitValue();

                                grid.getStore().load({
                                    params: {
                                        dtStart: dt_start_vente,
                                        dtEnd: dt_end_vente,
                                        search_value: field.getValue(),
                                        origine: Ext.getCmp('origine_lot').getValue() || '' /* plan du 29/11, point 15 */
                                    }
                                });
                            }

                        }
                    }
                }, {
                    xtype: 'tbseparator'
                },
                {
                    /* plan du 29/11, point 15 : origine du lot (bon de livraison ou saisie manuelle de la fiche article) */
                    xtype: 'combobox',
                    id: 'origine_lot',
                    fieldLabel: 'Origine',
                    labelWidth: 45,
                    width: 215,
                    editable: false,
                    queryMode: 'local',
                    displayField: 'libelle',
                    valueField: 'code',
                    value: '',
                    store: Ext.create('Ext.data.Store', {
                        fields: ['code', 'libelle'],
                        data: [
                            {code: '', libelle: 'Tous'},
                            {code: 'BL', libelle: 'BL'},
                            {code: 'MANUEL', libelle: 'Saisie manuelle fiche article'}
                        ]
                    }),
                    listeners: {
                        select: function (combo) {
                            var grid = Ext.getCmp('LotGrid');
                            grid.getStore().loadPage(1, {
                                params: {
                                    dtStart: Ext.getCmp('dt_start_lot').getSubmitValue(),
                                    dtEnd: Ext.getCmp('dt_end_lot').getSubmitValue(),
                                    search_value: Ext.getCmp('rechlot').getValue(),
                                    origine: combo.getValue() || ''
                                }
                            });
                        }
                    }
                }, {
                    xtype: 'tbseparator'
                },
                {
                    xtype: 'datefield',
                    format: 'd/m/Y',
                    emptyText: 'Date debut',
                    submitFormat: 'Y-m-d',
                    fieldLabel: 'Du',
                    labelWidth: 20,
                    width: 115, /* demande du 29/11 : largeur fixe, la barre tient sur une ligne (bouton d inventaire arme compris) */
                    id: 'dt_start_lot',
                    listeners: {
                        change: function () {
                            Ext.getCmp('dt_end_lot').setMinValue(this.getValue());
                        }
                    }

                }, {
                    xtype: 'tbseparator'
                }

                ,
                {
                    xtype: 'datefield',
                    format: 'd/m/Y',
                    emptyText: 'Date debut',
                    submitFormat: 'Y-m-d',
                    fieldLabel: 'Au',
                    labelWidth: 20,
                    width: 115,
                    id: 'dt_end_lot',
                    listeners: {
                        change: function () {

                            Ext.getCmp('dt_start_lot').setMaxValue(this.getValue());
                        }
                    }

                }

                , {
                    xtype: 'tbseparator'
                },
                {
                    // flex: 0.4,
                    minWidth: 80,
                    xtype: 'button',
                    iconCls: 'searchicon',
                    text: 'Rechercher',
                    listeners: {
                        click: function () {
                            var grid = Ext.getCmp('LotGrid');
                            var dt_start_vente = Ext.getCmp('dt_start_lot').getSubmitValue();
                            var dt_end_vente = Ext.getCmp('dt_end_lot').getSubmitValue();
                            var search_value = Ext.getCmp('rechlot').getValue();

                            grid.getStore().load({
                                params: {
                                    dtStart: dt_start_vente,
                                    dtEnd: dt_end_vente,
                                    search_value: search_value,
                                    origine: Ext.getCmp('origine_lot').getValue() || '' /* plan du 29/11, point 15 */
                                }
                            });
                        }
                    }


                }, {
                    xtype: 'tbseparator'
                }
              ,
                {
                    minWidth: 80,
                    xtype: 'button',
                    text: 'Imprimer',
                    iconCls: 'printable',
//                    glyph: 0xf1c1,
                    listeners: {
                        click: function () {

                            var dt_start_vente = Ext.getCmp('dt_start_lot').getSubmitValue();
                            var dt_end_vente = Ext.getCmp('dt_end_lot').getSubmitValue();
                            var search_value = Ext.getCmp('rechlot').getValue();
                            var linkUrl = "../webservices/commandemanagement/lots/ws_lot_pdf.jsp" + "?dt_start_vente=" + dt_start_vente + "&dt_end_vente=" + dt_end_vente + "&search_value=" + encodeURIComponent(search_value || '')
                                    + "&origine=" + encodeURIComponent(Ext.getCmp('origine_lot').getValue() || ''); /* plan du 29/11, point 15 */
                            window.open(linkUrl);

                        }
                    }


                }
                , {
                    xtype: 'tbseparator'
                },
                {
                    /* demande du 29/11 : export de TOUTES les lignes du resultat (memes filtres que la grille) */
                    xtype: 'button',
                    itemId: 'btnExporterLots',
                    text: 'Exporter',
                    iconCls: 'export_excel_icon',
                    tooltip: 'Exporter toutes les lignes du résultat (filtres compris)',
                    menu: [{
                            text: 'Fichier CSV', itemId: 'exporterLotsCsv',
                            handler: function () {
                                window.location = '../api/v1/lot/listlot/export?' + Ext.Object.toQueryString(
                                        Ext.apply({format: 'csv'}, Ext.getCmp('LotStockManagerID').filtresLots()));
                            }
                        }, {
                            text: 'Fichier Excel', itemId: 'exporterLotsExcel',
                            handler: function () {
                                window.location = '../api/v1/lot/listlot/export?' + Ext.Object.toQueryString(
                                        Ext.apply({format: 'excel'}, Ext.getCmp('LotStockManagerID').filtresLots()));
                            }
                        }]
                },
                {
                    /* demande du 29/11 : inventaire des produits de tous les lots du resultat ; confirmation dans le
                       bouton (1er clic = « Confirmer : ... », 2e clic dans les 5 s = creation), jamais de fenetre */
                    xtype: 'button',
                    itemId: 'btnInventaireLots',
                    text: 'Créer un inventaire',
                    icon: 'resources/images/icons/fam/add.png',
                    tooltip: 'Créer un inventaire avec les produits de tous les lots du résultat (filtres compris)',
                    handler: function (b) {
                        Ext.getCmp('LotStockManagerID').creerInventaireLots(b);
                    }
                }


            ]
        }

    ]

});


