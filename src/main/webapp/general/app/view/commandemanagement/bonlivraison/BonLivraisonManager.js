
var url_services_pdf_bonlivraison = '../webservices/commandemanagement/bonlivraison/ws_generate_pdf.jsp';
var Me;
var store_bl;
var myAppController;
Ext.util.Format.decimalSeparator = ',';
Ext.util.Format.thousandSeparator = '.';
function amountformat(val) {
    return Ext.util.Format.number(val, '0,000.');
}

Ext.define('testextjs.view.commandemanagement.bonlivraison.BonLivraisonManager', {
    extend: 'Ext.grid.Panel',
    xtype: 'bonlivraisonmanager',
    id: 'bonlivraisonmanagerID',
    frame: true,
//    collapsible: true,
    animCollapse: false,
    title: 'Gestion des entrees',
    plain: true,
    maximizable: true,
    closable: false,

    initComponent: function () {
        myAppController = Ext.create('testextjs.controller.App', {});

        Me = this;

        var itemsPerPage = 9999;
        store_bl = new Ext.data.Store({
            model: 'testextjs.model.BonLivraison',
            pageSize: itemsPerPage,
            autoLoad: false,
            proxy: {
                type: 'ajax',
                url: '../api/v1/commande/list-bons',
                reader: {
                    type: 'json',
                    root: 'data',
                    totalProperty: 'total'
                },
                timeout: 240000
            },
            sorters: [{
        property: 'dt_DATE_LIVRAISON',
        direction: 'ASC' // ou 'DESC' pour un ordre croissant
    }]

        });

        Ext.apply(this, {
            width: '98%',
            height: valheight,
            store: store_bl,
            id: 'gridpanelLivraisonID',
            columns: [
                {
                    header: 'lg_BON_LIVRAISON_ID',
                    dataIndex: 'lg_BON_LIVRAISON_ID',
                    hidden: true,
                    flex: 1,
                    editor: {
                        allowBlank: false
                    }

                },
                {
                    xtype: 'rownumberer',
                    text: 'LG',
                    width: 45,
                    sortable: true/*,
                     locked: true*/
                },
                // str_REF
                {
                    header: 'Ref.',
                    dataIndex: 'str_REF_LIVRAISON',
                    flex: 1,
                                    renderer: function (value) {
                                        return '<span style="color:blue; font-weight:bold; font-size:1em;">'+ value +'</span>';
                                    }
                },
                {
                    header: 'Grossiste',
                    dataIndex: 'str_GROSSISTE_LIBELLE',
                    flex: 1,
                                    renderer: function (value) {
                                        return '<span style="color:blue; font-weight:bold; font-size:1em;">'+ value +'</span>';
                                    }
                },
                {
                    header: 'Ref.CMDE',
                    dataIndex: 'str_REF_ORDER',
                    flex: 1
                },
                // int_NBRE_LIGNE_BL_DETAIL
                {
                    header: 'Lignes',
                    dataIndex: 'int_NBRE_LIGNE_BL_DETAIL',
                    align: 'right',
                    flex: 0.5,
                                    renderer: function (value) {
                                        return '<span style="color:blue; font-weight:bold; font-size:1em;">'+ value +'</span>';
                                    }
                },

                {
                    header: 'Date',
                    dataIndex: 'dt_DATE_LIVRAISON',
                    align: 'right',
                    flex: 1,
                                    renderer: function (value) {
                                        return '<span style="color:blue; font-weight:bold; font-size:1em;">'+ value +'</span>';
                                    }
                },
                {
                    header: 'MONTANT.HT',
                    dataIndex: 'PRIX_ACHAT_TOTAL',
//                    renderer: amountformat,
                    align: 'right',
                    flex: 1,
                    renderer: function (value, metadata, record) {

                        /* plan du 17/12, point 7 : le HT du bon comprend les frais d'expedition, les lignes non */
                        var frais = record.get('int_FRAIS_EXPEDITION') || 0;
                        if (frais) {
                            metadata.tdAttr = 'data-qtip="' + Ext.String.htmlEncode('Lignes ' + amountformat(value)
                                    + ' + frais d\'expédition ' + amountformat(frais) + ' = ' + amountformat(Number(value) + frais)) + '"';
                        }
                        if ((frais ? Number(record.get('PRIX_ACHAT_TOTAL')) + frais : record.get('PRIX_ACHAT_TOTAL')) != record.get('int_MHT')) {
                            return '<span style="color: red">' + value + '</span>';
                        } else {
                            return '<span style="color:green; font-weight:bold; font-size:1em;">' + amountformat(value) + '</span>';
                        }
                    }
                },
                {
                    header: 'PRIX.BL.HT',
                    dataIndex: 'int_MHT',
                    xtype: 'numbercolumn',
                    align: 'right',
                                    renderer: function (value) {
                                        return '<span style="color:green; font-weight:bold; font-size:1em;">' + amountformat(value) + '</span>';
                                    },
                    format: '0,000.',

                    flex: 1
                },
                {
                    header: 'TVA',
                    dataIndex: 'int_TVA',
                    xtype: 'numbercolumn',
                    align: 'right',
                    format: '0,000.',
                                    renderer: function (value) {
                                        return '<span style="color:green; font-weight:bold; font-size:1em;">' + amountformat(value) + '</span>';
                                    },
                    flex: 1
                },
                {
                    header: 'PRIX.BL.TTC',
                    dataIndex: 'int_HTTC',
                    xtype: 'numbercolumn',
                    align: 'right',
                                    renderer: function (value) {
                                        return '<span style="color:green; font-weight:bold; font-size:1em;">' + amountformat(value) + '</span>';
                                    },
                    format: '0,000.',

                    flex: 1
                },
                {
                    header: 'Op&eacute;rateur',
                    dataIndex: 'lg_USER_ID',
                    align: 'center',
                    flex: 1
                },
                {
                    /* demande du 02/12 : resultat de l'entree en lot pour les BL restes dans la liste (refus, erreur) */
                    header: 'Entrée en lot',
                    dataIndex: 'raisonLot',
                    itemId: 'colEntreeLot',
                    hidden: true,
                    flex: 2,
                    renderer: function (v, m, r) {
                        if (!r.get('resultatLot')) {
                            return '';
                        }
                        var c = r.get('resultatLot') === 'ECHEC' ? '#b91c1c' : '#6b7280';
                        var t = (r.get('resultatLot') === 'ECHEC' ? 'En échec' : 'Ignoré') + (v ? ' : ' + v : '');
                        m.tdAttr = 'data-qtip="' + Ext.String.htmlEncode(Ext.String.htmlEncode(t)) + '"';
                        return '<span style="color:' + c + '">' + Ext.String.htmlEncode(t) + '</span>';
                    }
                },
                {
                    xtype: 'actioncolumn',
                    //width: 80,
                    flex: 1,
                    sortable: false,
                    menuDisabled: true,
                    items: [{
                            icon: 'resources/images/icons/fam/folder_go.png',
                            tooltip: 'Detail livraison',
                            scope: this,
                            handler: this.onManageDetailsClick
                        }, '-', {
                            icon: 'resources/images/icons/fam/delete.png',
                            tooltip: 'Supprimer',
                            scope: this,
                            handler: this.onRemoveClick
                        }


                    ]
                }

            ],
            /* demande du 02/12 : cases a cocher et « tout sélectionner » (case d'en-tete), pour entrer plusieurs BL en une
               fois ; colonne masquee sans le droit « Entrée en stock de BL en lot » (super administrateur par defaut) */
            selModel: Ext.create('Ext.selection.CheckboxModel', {
                checkOnly: true,
                mode: 'SIMPLE',
                listeners: {
                    beforeselect: function () {
                        return Me.lotAutorise === true && !Me.lotEnCours && !Me.lotArme();
                    },
                    beforedeselect: function () {
                        return !Me.lotEnCours && !Me.lotArme();
                    },
                    selectionchange: function () {
                        Me.majBoutonLot();
                    }
                }
            }),
            tbar: [
                {
                    xtype: 'textfield',
                    id: 'rechecher',
                    name: 'suggestion',
                    flex: 1,
                    emptyText: 'Recherche',
                    listeners: {
                        'render': function (cmp) {
                            cmp.getEl().on('keypress', function (e) {
                                if (e.getKey() === e.ENTER) {
                                    Me.onRechClick();

                                }
                            });
                        }
                    }
                }, '-',

                {
                    text: 'rechercher',
                    tooltip: 'rechercher',
                    iconCls: 'searchicon',
                    scope: this,
                    handler: this.onRechClick
                }, {
                    xtype: 'tbseparator', itemId: 'sepEntreeLot', hidden: true
                }, {
                    /* demande du 02/12 : entree en stock des BL coches, confirmee dans le bouton */
                    xtype: 'button',
                    itemId: 'btnEntreeStockLot',
                    text: 'ENTRER EN STOCK (0 BL)',
                    tooltip: 'Entrer en stock en une fois les BL cochés (chacun comme « ENTREE EN STOCK » de son détail)',
                    cls: 'btn-primary',
                    hidden: true,
                    disabled: true,
                    scope: this,
                    handler: this.onEntreeStockLot
                }, {
                    xtype: 'tbtext', itemId: 'bilanEntreeLot', text: ''
                }
            ],
            bbar: {
                xtype: 'pagingtoolbar',
                pageSize: 10,
                store: store_bl,
                displayInfo: true,
                plugins: new Ext.ux.ProgressBarPager()
            }
        });

        this.callParent();

        this.on('afterlayout', this.loadStore, this, {
            delay: 1,
            single: true
        });
    },
    loadStore: function () {
        this.getStore().load({
            callback: this.onStoreLoad
        });
        this.chargerDroitLot();
    },

    /* ---- demande du 02/12 : entree en stock de BL en lot ---- */
    chargerDroitLot: function () {
        var me = this, hd = me.headerCt.child('gridcolumn[isCheckerHd]');
        me.lotAutorise = false;
        if (hd) {
            hd.hide();
        }
        Ext.Ajax.request({
            url: '../api/v1/commande/bons/entree-stock-lot/autorisation', method: 'GET',
            success: function (resp) {
                var o = Ext.JSON.decode(resp.responseText, true) || {};
                if (o.authorize !== true || me.isDestroyed) {
                    return;
                }
                me.lotAutorise = true;
                if (hd) {
                    hd.show();
                }
                me.down('#sepEntreeLot').show();
                me.down('#btnEntreeStockLot').show();
                me.majBoutonLot();
            }
        });
    },

    /** Bouton arme (premier clic de la confirmation) : la selection ne change plus. */
    lotArme: function () {
        var b = this.down && this.down('#btnEntreeStockLot');
        return !!(b && b.prestigeConfirmation);
    },

    idsCoches: function () {
        return Ext.Array.map(this.getSelectionModel().getSelection(), function (r) {
            return r.get('lg_BON_LIVRAISON_ID');
        });
    },

    majBoutonLot: function () {
        var b = this.down('#btnEntreeStockLot'), n = this.idsCoches().length;
        if (!b || this.lotEnCours || this.lotArme()) {
            return;
        }
        b.setText('ENTRER EN STOCK (' + n + ' BL)');
        b.setDisabled(n === 0);
    },

    onEntreeStockLot: function (b) {
        var me = this, ids = me.idsCoches();
        if (!ids.length || me.lotEnCours) {
            return;
        }
        PrestigeConfirmation.bouton(b, 'Confirmer : entrer ' + ids.length + ' BL en stock ?', function () {
            /* grise des le clic de confirmation : un double clic n'envoie qu'une fois */
            me.lotEnCours = true;
            b.disable();
            b.setText('Entrée en cours…');
            me.down('#bilanEntreeLot').setText('');
            me.setLoading('Entrée en stock de ' + ids.length + ' BL…');
            Ext.Ajax.request({
                url: '../api/v1/commande/bons/entree-stock-lot', method: 'POST', timeout: 1800000,
                headers: {'Content-Type': 'application/json'},
                params: Ext.JSON.encode({ids: ids}),
                success: function (resp) {
                    me.finEntreeLot(Ext.JSON.decode(resp.responseText, true) || {});
                },
                failure: function (resp) {
                    var o = Ext.JSON.decode(resp.responseText, true) || {};
                    me.finEntreeLot({success: false, msg: o.msg || (resp.status === 403 ? 'Droit manquant' : 'Le serveur ne répond pas.')});
                }
            });
        });
    },

    finEntreeLot: function (o) {
        var me = this, bilan = me.down('#bilanEntreeLot');
        if (me.isDestroyed) {
            return;
        }
        me.setLoading(false);
        if (!o.success) {
            me.lotEnCours = false;
            bilan.setText('<span style="color:#b91c1c"><b>' + Ext.String.htmlEncode(o.msg || 'Entrée impossible.') + '</b></span>');
            me.majBoutonLot();
            return;
        }
        var parId = {};
        Ext.each(o.bilan || [], function (r) {
            parId[r.blId] = r;
        });
        bilan.setText('<b>Bilan :</b> ' + o.entres + ' BL entré(s) en stock, ' + o.ignores + ' ignoré(s), '
                + '<span style="color:' + (o.echecs ? '#b91c1c' : 'inherit') + '">' + o.echecs + ' en échec</span>'
                + (o.ignores || o.echecs ? ' (colonne « Entrée en lot »)' : '') + '.');
        /* les BL entres quittent la liste ; ceux qui restent portent leur resultat */
        me.getStore().load({
            callback: function () {
                me.lotEnCours = false;
                if (me.isDestroyed) {
                    return;
                }
                var col = me.down('#colEntreeLot'), marque = false;
                me.getStore().each(function (rec) {
                    var r = parId[rec.get('lg_BON_LIVRAISON_ID')];
                    if (r && r.resultat !== 'ENTRE') {
                        rec.set({resultatLot: r.resultat, raisonLot: r.raison || ''});
                        rec.commit(true);
                        marque = true;
                    }
                });
                if (marque && col) {
                    col.show();
                }
                me.getView().refresh();
                me.getSelectionModel().deselectAll();
                me.majBoutonLot();
            }
        });
    },
    onStoreLoad: function () {


    },
    onManageDetailsClick: function (grid, rowIndex) {

        var rec = grid.getStore().getAt(rowIndex);
        var xtype = "bonlivraisondetail";
     
        testextjs.app.getController('App').onLoadNewComponentWithDataSource(xtype, "Details de la livraison", rec.get('lg_BON_LIVRAISON_ID'), rec.data);
    },

    onRemoveClick: function (grid, rowIndex) {
        PrestigeConfirmation.ligne('Message', 'confirm la suppresssion', function () {
                        var rec = grid.getStore().getAt(rowIndex);
                        myAppController.ShowWaitingProcess();
                        Ext.Ajax.request({
                            method: 'DELETE',
                            url: '../api/v1/commande/bon/' + rec.get('lg_BON_LIVRAISON_ID'),
                            timeout: 240000,

                            success: function (response)
                            {
                                myAppController.StopWaitingProcess();

                                grid.getStore().reload();
                            },
                            failure: function (response)
                            {
                                grid.getStore().reload();

                            }
                        });
                        return;
                    });

    },

    onRechClick: function () {
        var val = Ext.getCmp('rechecher');
        this.getStore().load({
            timeout: 240000,
            params: {
                query: val.value
            }
        });
    }

});