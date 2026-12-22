/* global Ext */



var url_services_data_typefacture = '../webservices/sm_user/typefacture/ws_data.jsp';
var url_services_transaction_facturation = '../api/v1/facture-tiers-payant/transaction?mode=';
var url_services_pdf_tiers_payant = '../webservices/sm_user/facturation/ws_rp_facture_tiers_payant.jsp?lg_FACTURE_ID=';
var url_services_pdf_fournisseurs = '../webservices/sm_user/facturation/ws_rp_facture_fournisseur.jsp?lg_FACTURE_ID=';
var url_services_data_tiers_payant = '../webservices/tierspayantmanagement/tierspayant/ws_search_data.jsp';
var Me;
var valdatedebut;
var valdatefin;
var myAppController;
var CODEFACTURE = "";
var GROUPE_ID_FACTURE = "";
 var win ;
function amountformat(val) {
    return Ext.util.Format.number(val, '0,000.');
}
Ext.define('testextjs.view.tierspayantmanagement.groupetierspayant.action.facturegroupe', {
    extend: 'Ext.window.Window',
    
    maximizable: true,
    xtype: 'facturegroupe',
    id: 'facturegroupeID',
    requires: [
        'Ext.selection.CellModel',
        'Ext.grid.*',
        'Ext.window.Window',
        'Ext.data.*',
        'Ext.util.*',
        'Ext.form.*',
        'Ext.JSON.*',
        'testextjs.model.Facture',
        'testextjs.view.sm_user.editfacture.action.add',
        'Ext.ux.ProgressBarPager'

    ],
    title: 'Gestion des facturations ',
     config: {
        odatasource: '',
        parentview: '',
        mode: '',
        titre: '',
        ogroupe: ''
    },
    initComponent: function () {

        Me = this;
         Oview = this.getParentview();
        CODEFACTURE = this.getOdatasource();
        // identifiant du groupe transmis par la grille des factures de groupe : evite de
        // confondre deux factures de groupes differents portant le meme code (ex 2025/2026)
        GROUPE_ID_FACTURE = this.getOgroupe() || '';
        myAppController = Ext.create('testextjs.controller.App', {});
        var itemsPerPage = 20;
        var store = new Ext.data.Store({
            model: 'testextjs.model.Facture',
            pageSize: itemsPerPage,
            autoLoad: false,
            proxy: {
                type: 'ajax',
                url: '../api/v1/groupe-tierspayant/invoice-details',
                reader: {
                    type: 'json',
                    root: 'data',
                    totalProperty: 'total'
                }
            }

        });
        store.load({params: {CODEFACTURE: CODEFACTURE, lg_GROUPE_ID: GROUPE_ID_FACTURE}});
        var searchstore = Ext.create('testextjs.store.Statistics.TiersPayans');


      





        // cet objet EST la fenetre : en creer une seconde le laissait mal initialise (erreur a chaque ouverture)
        win = this;
        Ext.apply(this, {
            autoShow: true, title: this.getTitre(),
            maximizable: true,
            width: '95%',
            // tient sur un petit ecran (1280x600)
            height: Math.min(620, Ext.Element.getViewportHeight() - 20),
            minWidth: 300,
            minHeight: 200,
            layout: 'fit',
            plain: true,
            items: [
                
                 {
                     xtype:'grid',
           // width: "98%",
          //  height: 580,
           // cls: 'custompanel',

            store: store,
            id: 'goupInvoiceGRIDID',
            columns: [{
                    header: 'lg_FACTURE_ID',
                    dataIndex: 'lg_FACTURE_ID',
                    hidden: true,
                    width: 50
                }, {
                    header: 'Code Facture',
                    dataIndex: 'str_CODE_FACTURE',
                    flex: 0.5

                }, {
                    header: 'Organisme',
                    dataIndex: 'str_CUSTOMER_NAME',
                    flex: 1
                }, {
                    header: 'P&eacute;riode',
                    dataIndex: 'str_PERIODE',
                    flex: 1.5

                }, {
                    header: 'Nombre de Dossiers',
                    dataIndex: 'int_NB_DOSSIER',
                    flex: 0.5,
                    align: 'right',
                    renderer: amountformat
                }
                , {
                    header: 'Montant Brut',
                    dataIndex: 'MONTANTBRUT',
                    flex: 1,
                    renderer: amountformat,
                    align: 'right'
                }
                , {
                    header: 'Montant Remise',
                    dataIndex: 'MONTANTREMISE',
                    flex: 1,
                    renderer: amountformat,
                    align: 'right'
                }, {
                    header: 'Montant Forfaitaire',
                    dataIndex: 'MONTANTFORFETAIRE',
                    flex: 1,
                    renderer: amountformat,
                    align: 'right'
                }, {
                    header: 'Montant.Net',
                    dataIndex: 'dbl_MONTANT_CMDE',
                    flex: 1,
                    renderer: amountformat,
                    align: 'right'
                }

                , {
                    header: 'Montant Pay&eacute;',
                    dataIndex: 'dbl_MONTANT_PAYE',
                    flex: 1,
                    renderer: amountformat,
                    align: 'right'
                }, {
                    header: 'Montant Restant',
                    dataIndex: 'dbl_MONTANT_RESTANT',
                    flex: 1,
                    renderer: amountformat,
                    align: 'right'
                },
                {
                    header: 'Date',
                    dataIndex: 'dt_CREATED',
                    flex: 1

                },

                // Trois indicateurs d'un seul coup d'oeil, sans en-tete pour ne pas manger la largeur :
                // certification FNE, avoir FNE, et reglement. Purement informatifs (aucune action).
                {
                    xtype: 'actioncolumn',
                    width: 28,
                    sortable: false,
                    menuDisabled: true,
                    items: [{
                            getClass: function (v, meta, rec) {
                                return PrestigeModeFne.piece(rec).certifiee ? 'certifiee-oui' : 'x-hide-display';
                            },
                            getTip: function (v, meta, rec) {
                                // date inconnue = certification anterieure a la trace fne_invoice ;
                                // on le dit, sinon l'absence de date passe pour un oubli du logiciel
                                var piece = PrestigeModeFne.piece(rec), quand = piece.date;
                                return 'Certifi&eacute;e &agrave; la FNE' + (piece.test ? ' en TEST, sans valeur fiscale,' : '')
                                        + (quand ? ' le ' + quand
                                                : ' (date inconnue : certification ant&eacute;rieure &agrave; la'
                                                + ' version actuelle)')
                                        + ' : ne sera pas renvoy&eacute;e';
                            },
                            handler: function () {
                            }
                        }]
                },
                {
                    xtype: 'actioncolumn',
                    width: 28,
                    sortable: false,
                    menuDisabled: true,
                    items: [{
                            getClass: function (v, meta, rec) {
                                return PrestigeModeFne.piece(rec).avoir ? 'avoir-oui' : 'x-hide-display';
                            },
                            getTip: function (v, meta, rec) {
                                var piece = PrestigeModeFne.piece(rec), quand = piece.avoirDate;
                                return (piece.test ? 'Avoir de TEST &eacute;mis : ' : 'Avoir FNE &eacute;mis : ') + piece.avoir
                                        + (quand ? ', effectu&eacute; le ' + quand : '');
                            },
                            handler: function () {
                            }
                        }]
                },
                {
                    xtype: 'actioncolumn',
                    width: 28,
                    sortable: false,
                    menuDisabled: true,
                    items: [{
                            // rappel visuel : facture soldee, ou partiellement reglee
                            getClass: function (v, meta, rec) {
                                if (rec.get('str_STATUT') === 'paid') {
                                    return 'reglee-totale';
                                }
                                return Number(rec.get('dbl_MONTANT_PAYE') || 0) > 0 ? 'reglee-partielle'
                                        : 'x-hide-display';
                            },
                            getTip: function (v, meta, rec) {
                                if (rec.get('str_STATUT') === 'paid') {
                                    return 'Facture sold&eacute;e';
                                }
                                return 'R&eacute;glement partiel effectu&eacute;';
                            },
                            handler: function () {
                            }
                        }]
                },
                        {
                    xtype: 'actioncolumn',
                    width: 30,
                    sortable: false,
                    menuDisabled: true,
                    items: [{
                            getClass: function (v, meta, rec) {

                                if (rec.get('str_STATUT') !== "paid") {
                                    return 'unpaid';
                                } else {
                                    return 'paid';
                                }
                            },
                            getTip: function (v, meta, rec) {
                                if (rec.get('str_STATUT') !== "paid") {
                                    return 'Supprimer ';
                                } else {
                                    return 'Sold&eacute;e ';
                                }
                            },
                            scope: this,
                            handler: this.onRemoveClick

                        }

                    ]
                },
                {
                    xtype: 'actioncolumn',
                    width: 30,
                    sortable: false,
                    menuDisabled: true,
                    items: [{
                            icon: 'resources/images/icons/fam/grid.png',
                            tooltip: 'Detail Bordereau',
                            scope: this,
                            handler: this.viewdetailFacture
                        }]
                },
                {
                    xtype: 'actioncolumn',
                    width: 30,
                    sortable: false,
                    menuDisabled: true,
                    items: [{
                            getClass: function (v, meta, rec) {
                                return 'printable';
                            },
                            getTip: function (v, meta, rec) {
                                return 'Imprimer Bordereau ';
                            },
                            scope: this,
                            handler: this.onPdfClick
                        }]
                }
                ],
            selModel: {
                selType: 'cellmodel'
            },
            tbar: [
                {
                    xtype: 'textfield',
                    id: 'rechecherFactureGroupe',
                    width: 300,
                    emptyText: 'Rech',
                    listeners: {
                        specialKey: function (field, e) {

                            if (e.getKey() === e.ENTER) {

                                var val = field.getValue();
                                var lg_customer_id = "";

                                if (Ext.getCmp('lgTIERSPAYANTID').getValue() !== null && Ext.getCmp('lgTIERSPAYANTID').getValue() !== "") {
                                    lg_customer_id = Ext.getCmp('lgTIERSPAYANTID').getValue();
                                }

                                Ext.getCmp('goupInvoiceGRIDID').getStore().load({
                                    params: {
                                        search_value: val,

                                        CODEFACTURE: CODEFACTURE,
                                        lg_GROUPE_ID: GROUPE_ID_FACTURE,
                                        lgTP: lg_customer_id
//
                                    }
                                });


                            }

                        }
                    }
                }, '-', {
                    xtype: 'combobox',
                    id: 'lgTIERSPAYANTID',
                    flex: 2,
                    store: searchstore,
                    pageSize: 10,
                    valueField: 'lg_TIERS_PAYANT_ID',
                    displayField: 'str_FULLNAME',
                    minChars: 2,
                    queryMode: 'remote',
                    enableKeyEvents: true,
                    emptyText: 'Selectionner tiers payant...',
                    listConfig: {
                        loadingText: 'Recherche...',
                        emptyText: 'Pas de donn&eacute;es trouv&eacute;es.',
                        getInnerTpl: function () {
                            return '<span>{str_FULLNAME}</span>';
                        }

                    },
                    listeners: {
                        keypress: function (field, e) {

                            if (e.getKey() === e.BACKSPACE || e.getKey() === 46) {

                                if (field.getValue().length <= 2) {
                                    field.getStore().load();
                                }

                            }

                        },
                        select: function (cmp) {

                            Me.onRechClick();
                        }

                    }
                },
                
              {
                    xtype: 'tbseparator'
                }, {
                    text: 'rechercher',
                    tooltip: 'rechercher',
                    iconCls: 'ventesearch',
                    width: 100,
                    scope: this,
                    handler: this.onRechClick
                }


            ],
            bbar: {
                xtype: 'pagingtoolbar',
                pageSize: 10,
                store: store,
                displayInfo: true,
                plugins: new Ext.ux.ProgressBarPager()
                ,
                listeners: {
                    beforechange: function (page, currentPage) {
                        var myProxy = this.store.getProxy();
                        myProxy.params = {
                            search_value: '',
                            CODEFACTURE: '',
                            lgTP: ''
                        };
                        var val = Ext.getCmp('rechecherFactureGroupe').getValue();
                        var lg_customer_id = "";

                        if (Ext.getCmp('lgTIERSPAYANTID').getValue() !== null && Ext.getCmp('lgTIERSPAYANTID').getValue() !== "") {
                            lg_customer_id = Ext.getCmp('lgTIERSPAYANTID').getValue();
                        }

                        myProxy.setExtraParam('CODEFACTURE', CODEFACTURE);
                        myProxy.setExtraParam('lg_GROUPE_ID', GROUPE_ID_FACTURE);
                        myProxy.setExtraParam('lgTP', lg_customer_id);
                        myProxy.setExtraParam('search_value', val);


                    }

                }
            }
        }
            ]
            
            
            
            
            ,
            buttons: [

                {
                    text: 'Fermer',
                    handler: function () {
                        win.close();
                    }
                }]

        });
        this.callParent(arguments);


    },
    loadStore: function () {
        this.getStore().load({
            callback: this.onStoreLoad
        });
    },
    onStoreLoad: function () {
    },
   
   
    viewdetailFacture: function (grid, rowIndex) {
        var rec = grid.getStore().getAt(rowIndex);


        new testextjs.view.sm_user.editfacture.action.detailTransactionTiersPayant({
            odatasource: rec.data,
            parentview: this,
            mode: "detail_transaction",
            titre: "Detail Bordereau [" + rec.get('str_CUSTOMER_NAME') + "]"
        });


    },
    
    onRemoveClick: function (grid, rowIndex) {
        var rec = grid.getStore().getAt(rowIndex);
        if (rec.get('str_STATUT') !== "paid") {

            PrestigeConfirmation.ligne('Message', 'confirmez la suppresssion', function () {

                            myAppController.ShowWaitingProcess();
                            Ext.Ajax.request({
                                // URL en dur : la globale est redefinie par d'autres ecrans (JSP)
                                url: '../api/v1/facture-tiers-payant/transaction?mode=delete',
                                params: {
                                    lg_FACTURE_ID: rec.get('lg_FACTURE_ID'),
                                    mode: 'delete'
                                },
                                success: function (response)
                                {
                                    myAppController.StopWaitingProcess();

                                    var object = Ext.JSON.decode(response.responseText, false);
                                    if (object.success === "1") {
                                        Ext.MessageBox.alert('Infos', "La facture a &eacute;t&eacute; supprim&eacute;e");
                                    } else {
                                        Ext.MessageBox.show({
                                            title: 'Avertissement',
                                            width: 320,
                                            msg: 'Cette facture a subit un r&eacute;glement',
                                            buttons: Ext.MessageBox.OK,
                                            icon: Ext.MessageBox.WARNING
                                        });

                                    }
                                    grid.getStore().load();
                                },
                                failure: function (response)
                                {
                                    myAppController.StopWaitingProcess();
                                    var object = Ext.JSON.decode(response.responseText, false);
                                    //  alert(object);

                                    console.log("Bug " + response.responseText);
                                    Ext.MessageBox.alert('Error Message', response.responseText);

                                }
                            });
                            return;
                        });

        }
    },
 
    onRechClick: function () {
        var val = Ext.getCmp('rechecherFactureGroupe').getValue();
        var lg_customer_id = "";

        if (Ext.getCmp('lgTIERSPAYANTID').getValue() !== null && Ext.getCmp('lgTIERSPAYANTID').getValue() !== "") {
            lg_customer_id = Ext.getCmp('lgTIERSPAYANTID').getValue();
        }

         Ext.getCmp('goupInvoiceGRIDID').getStore().load({
            params: {
                search_value: val,
                CODEFACTURE: CODEFACTURE,
                lg_GROUPE_ID: GROUPE_ID_FACTURE,
                lgTP: lg_customer_id
//
            }
        });
    },
    onPdfClick: function (grid, rowIndex) {
        var rec = grid.getStore().getAt(rowIndex);
        var typeFacture = rec.get('lg_TYPE_FACTURE_ID');
        var lg_FACTURE_ID = rec.get('lg_FACTURE_ID');
        var linkUrl = url_services_pdf_tiers_payant + lg_FACTURE_ID;
            window.open(linkUrl);
       

    },
    onPrint: function () {

        var lg_customer_id = Ext.getCmp('lgTIERSPAYANTID').getValue(),
                dt_fin = Ext.getCmp('datefin').getSubmitValue(), dt_debut = Ext.getCmp('datedebut').getSubmitValue()
                ;
        if (Ext.getCmp('lgTIERSPAYANTID').getValue() === null) {
            lg_customer_id = "";
        }
        var search_value = Ext.getCmp('rechecherFactureGroupe').getValue();

        var linkUrl = "../webservices/sm_user/facturation/ws_data_relever_facture.jsp" + "?lg_customer_id=" + lg_customer_id + "&dt_debut=" + dt_debut + "&dt_fin=" + dt_fin + "&search_value=" + search_value;
        window.open(linkUrl);



    }
});