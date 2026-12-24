var url_services_data_grossiste = '../webservices/configmanagement/grossiste/ws_data.jsp';
/* Cellule longue (lien) : texte coupe proprement, valeur entiere en info-bulle. */
function grossisteCelluleLongue(v, meta) {
    var t = Ext.String.htmlEncode(v || '');
    if (t) {
        meta.tdAttr = 'data-qtip="' + Ext.String.htmlEncode(t) + '"';
    }
    return t;
}
var url_services_transaction_grossiste = '../webservices/configmanagement/grossiste/ws_transaction.jsp?mode=';
var url_services_pdf_grossiste = '../webservices/configmanagement/grossiste/ws_generate_pdf.jsp';
// REST dedie a cet ecran (memes formats JSON que les JSP) : liste + create/update/toggle-statut
var url_rest_data_grossiste = '../api/v1/grossistes';
var url_services_rest_grossiste = '../api/v1/grossistes/';
var Me_Workflow;
Ext.define('testextjs.view.configmanagement.grossiste.GrossisteManager', {
    extend: 'Ext.grid.Panel',
    xtype: 'grossistemanager',
    id: 'grossistemanagerID',
    requires: [
        'Ext.selection.CellModel',
        'Ext.grid.*',
        'Ext.window.Window',
        'Ext.data.*',
        'Ext.util.*',
        'Ext.form.*',
        'Ext.JSON.*',
        'testextjs.model.Grossiste',
        'testextjs.view.configmanagement.grossiste.action.add',
        'Ext.ux.ProgressBarPager'

    ],
    title: 'Gestion des Grossistes',
    plain: true,
    maximizable: true,
//    tools: [{type: "pin"}],
    closable: false,
    frame: true,
    initComponent: function() {

        url_services_data_grossiste = '../webservices/configmanagement/grossiste/ws_data.jsp';
        Me_Workflow = this;

        var itemsPerPage = 20;
        var store = new Ext.data.Store({
            model: 'testextjs.model.Grossiste',
            pageSize: itemsPerPage,
            autoLoad: false,
            proxy: {
                type: 'ajax',
                url: url_rest_data_grossiste,
                reader: {
                    type: 'json',
                    root: 'results',
                    totalProperty: 'total'
                }
            }

        });


        Ext.apply(this, {
            width: '98%',
            height: 580,
            store: store,
            id: 'gridPrincipalID',
            columns: [{
                    header: 'lg_GROSSISTE_ID',
                    dataIndex: 'lg_GROSSISTE_ID',
                    hidden: true,
                    flex: 1,
                    editor: {
                        allowBlank: false
                    }

                },
                {
                    header: 'Nom',
                    dataIndex: 'str_LIBELLE',
                    flex: 1.3,
                    minWidth: 150,
                    renderer: grossisteCelluleLongue

                },
                /* Retours du 08/10 : champs PharmaML visibles des l'ouverture (memes libelles que la fiche) */
                {header: 'Agence', dataIndex: 'idrepartiteur', width: 72, tooltip: 'Code agence (identifiant répartiteur)'},
                {header: 'Lien PharmaML', dataIndex: 'str_URL_PHARMAML', flex: 1.2, minWidth: 120, renderer: grossisteCelluleLongue},
                {header: 'Secours', dataIndex: 'str_URL_PHARMAML_SECOURS', flex: 0.9, minWidth: 90, tooltip: 'Lien PharmaML de secours', renderer: grossisteCelluleLongue},
                {header: 'Récepteur', dataIndex: 'str_CODE_RECEPTEUR_PHARMA', width: 88, tooltip: 'Code récepteur'},
                {header: 'Client', dataIndex: 'str_ID_RECEPTEUR_PHARMA', width: 82, tooltip: 'Code client (identifiant de l\'officine chez le grossiste)'},
                {header: 'Officine', dataIndex: 'str_OFFICINE_ID', width: 84, tooltip: 'Identifiant officine'},
                {header: 'Version', dataIndex: 'str_PHARMAML_VERSION_CMDE', width: 84, tooltip: 'Version PharmaML de la commande'},
                {header: 'Contrôle', dataIndex: 'str_PHARMAML_CONTROLE', width: 96, tooltip: 'En-tête de contrôle Content-PharmaML',
                    renderer: function (v) {
                        return v ? Ext.String.htmlEncode(v) : '<span style="color:#8a97a6">Général</span>';
                    }},
                {header: 'Clé', dataIndex: 'cle_definie', itemId: 'colCle', width: 70, align: 'center', tooltip: 'Clé du grossiste enregistrée (la valeur n\'est jamais affichée)',
                    /* retours du 08/10 (4) : longueur de la cle a cote de la coche (la valeur reste sur le serveur) */
                    renderer: function (v, meta, r) {
                        if (!r.get('str_URL_PHARMAML')) {
                            return '';
                        }
                        if (!v) {
                            return '<span style="color:#c0392b">—</span>';
                        }
                        meta.tdAttr = 'data-qtip="' + Ext.String.htmlEncode('Clé enregistrée : ' + r.get('cle_longueur') + ' caractère(s). Vérifiable dans la fiche (Modifier).') + '"';
                        return '<span class="cle-etat">&#10003; <span style="color:#6b7b8c">' + r.get('cle_longueur') + ' car.</span></span>';
                    }},
                {header: 'Dispo', dataIndex: 'int_PHARMAML_DISPO', width: 58, align: 'center', tooltip: 'Interrogation de la disponibilité',
                    renderer: function (v, meta, r) {
                        return r.get('str_URL_PHARMAML') ? (v !== false ? 'Oui' : '<span style="color:#c0392b">Non</span>') : '';
                    }},
                {
                    header: 'Telephone',
                    dataIndex: 'str_TELEPHONE',
                    width: 112,
                    editor: {
                        allowBlank: false
                    }
                },
                {
                    header: 'Ville',
                    dataIndex: 'lg_VILLE_ID',
                    width: 88,
                    editor: {
                        allowBlank: false
                    }
                },
                // Colonnes conservees mais masquees (compatibilite / edition inline)
                {
                    header: 'Code',
                    dataIndex: 'str_CODE',
                    hidden: true,
                    flex: 1
                },
                {
                    header: 'Description',
                    dataIndex: 'str_DESCRIPTION',
                    hidden: true,
                    flex: 1
                },
                {
                    header: 'Adresse Rue 1',
                    dataIndex: 'str_ADRESSE_RUE_1',
                    hidden: true,
                    flex: 1,
                    editor: {
                        allowBlank: false
                    }
                },
                {
                    header: 'Mobile',
                    dataIndex: 'str_MOBILE',
                    hidden: true,
                    flex: 1,
                    editor: {
                        allowBlank: false
                    }
                },
                // onManageClick
                {
                    xtype: 'actioncolumn',
                    width: 30,
                    sortable: false,
                    menuDisabled: true,
                    items: [{
                            icon: 'resources/images/icons/fam/application_view_list.png',
                            tooltip: 'Detail Grossiste',
                            scope: this,
                            handler: this.onManageClick
                        }]
                },
                {
                    xtype: 'actioncolumn',
                    width: 30,
                    sortable: false,
                    menuDisabled: true,
                    items: [{
                            icon: 'resources/images/icons/fam/page_white_edit.png',
                            tooltip: 'Modifier',
                            scope: this,
                            handler: this.onEditClick
                        }]
                },
                /* demande du 23/12 : reglage des fichiers de ce grossiste (onglet « Fichiers d'importation ») */
                {
                    xtype: 'actioncolumn',
                    width: 30,
                    sortable: false,
                    menuDisabled: true,
                    items: [{
                            icon: 'resources/images/icons/fam/cog.png',
                            tooltip: 'Configurer les fichiers',
                            handler: function (grid, rowIndex) {
                                var r = grid.getStore().getAt(rowIndex), hub = grid.up('grossisteonglets');
                                if (hub) {
                                    hub.afficher('fichiers').ouvrir(r.get('lg_GROSSISTE_ID'), r.get('str_LIBELLE'));
                                }
                            }
                        }]
                },
                {
                    xtype: 'actioncolumn',
                    width: 30,
                    sortable: false,
                    menuDisabled: true,
                    items: [{
                            // La suppression definitive est remplacee par la desactivation
                            // (reversible via le bouton 'Desactives' de la barre d'outils)
                            icon: 'resources/images/icons/fam/disable.png',
                            tooltip: 'D&eacute;sactiver / R&eacute;activer ce grossiste',
                            scope: this,
                            handler: this.onToggleStatutClick
                        }]
                },
                {
                    xtype: 'actioncolumn',
                    width: 30,
                    sortable: false,
                    menuDisabled: true,
                    hidden: true, // bouton 'Supprimer' masque a la demande (fonction conservee)
                    items: [{
                            icon: 'resources/images/icons/fam/delete.gif',
                            tooltip: 'Supprimer un grossiste',
                            scope: this,
                            getClass: function (value, metadata, record) {
                                if (record.get('BTNDELETE')) {
                                    return '';
                                } else {
                                    return 'x-hide-display';
                                }
                            },
                            handler: this.onRemoveClick
                        }]
                }],
            selModel: {
                selType: 'cellmodel'
            },
            tbar: [
                {
                    text: 'Créer',
                    scope: this,
                    iconCls: 'addicon',
                    handler: this.onAddClick
                }, '-', {
                    xtype: 'textfield',
                    id: 'rechecher',
                    name: 'grossiste',
                    emptyText: 'Recherche',
                    listeners: {
                        'render': function(cmp) {
                            cmp.getEl().on('keypress', function(e) {
                                if (e.getKey() === e.ENTER) {
                                    Me_Workflow.onRechClick();

                                }
                            });
                        }
                    }
                }, {
                    text: 'rechercher',
                    tooltip: 'rechercher',
                    iconCls: 'searchicon',
                    scope: this,
                    handler: this.onRechClick
                }, '-', {
                    text: 'Imprimer',
                    id: 'P_BT_PRINT',
                    iconCls: 'printable',
                    handler: this.onPrintClick
                }, '-',
                {
                    text: 'Exporter CSV',
                    tooltip: 'EXPORTER CSV',
                    iconCls: 'export_csv_icon',
                    scope: this,
                    handler: this.onbtnexportCsv
                }, '-',
                {
                    text: 'Exporter EXCEL',
                    tooltip: 'EXPORTER EXCEL',
                    iconCls: 'export_excel_icon',
                    scope: this,
                    handler: this.onbtnexportExcel
                }, '->', {
                    text: 'D&eacute;sactiv&eacute;s',
                    id: 'BT_GROSSISTE_VOIR_DESACTIVES',
                    enableToggle: true,
                    hidden: true, // visible uniquement pour les profils administrateurs (voir est-admin)
                    icon: 'resources/images/icons/fam/disable.png',
                    tooltip: 'Afficher les grossistes d&eacute;sactiv&eacute;s (pour les r&eacute;activer)',
                    scope: this,
                    toggleHandler: function (btn, pressed) {
                        var store = this.getStore();
                        store.getProxy().setExtraParam('actifs', !pressed);
                        store.loadPage(1);
                    }
                }],
            bbar: {
                xtype: 'pagingtoolbar',
                pageSize: 10,
                store: store,
                displayInfo: true,
                plugins: new Ext.ux.ProgressBarPager()
            }
        });

        this.callParent();

        this.on('afterlayout', this.loadStore, this, {
            delay: 1,
            single: true
        }),
        // Le bouton 'Desactives' n'est propose qu'aux profils administrateurs
        Ext.Ajax.request({
            url: '../api/v1/roles/est-admin',
            method: 'GET',
            success: function (response) {
                var object = Ext.JSON.decode(response.responseText, true);
                var bouton = Ext.getCmp('BT_GROSSISTE_VOIR_DESACTIVES');
                if (object && object.authorize === true && bouton) {
                    bouton.show();
                }
            }
        });

        this.on('edit', function(editor, e) {

            Ext.Ajax.request({
                url: url_services_rest_grossiste + 'update',
                method: 'POST',
                params: {
                    lg_GROSSISTE_ID: e.record.data.lg_GROSSISTE_ID,
                    str_LIBELLE: e.record.data.str_LIBELLE,
                    str_DESCRIPTION: e.record.data.str_DESCRIPTION,
                    str_ADRESSE_RUE_1: e.record.data.str_ADRESSE_RUE_1,
                    str_ADRESSE_RUE_2: e.record.data.str_ADRESSE_RUE_2,
                    str_CODE_POSTAL: e.record.data.str_CODE_POSTAL,
                    str_BUREAU_DISTRIBUTEUR: e.record.data.str_BUREAU_DISTRIBUTEUR,
                    str_MOBILE: e.record.data.str_MOBILE,
                    str_TELEPHONE: e.record.data.str_TELEPHONE,
                    int_DELAI_REGLEMENT_AUTORISE: e.record.data.int_DELAI_REGLEMENT_AUTORISE,
                    dbl_CHIFFRE_DAFFAIRE: e.record.data.dbl_CHIFFRE_DAFFAIRE,
                    lg_TYPE_REGLEMENT_ID: e.record.data.lg_TYPE_REGLEMENT_ID,
                    lg_VILLE_ID: e.record.data.lg_VILLE_ID

                },
                success: function(response)
                {
                    console.log(response.responseText);
                    e.record.commit();
                    store.reload();
                },
                failure: function(response)
                {
                    console.log("Bug " + response.responseText);
                    alert(response.responseText);
                }
            });
        });


    },
    loadStore: function() {
        this.getStore().load({
            callback: this.onStoreLoad
        });
    },
    onStoreLoad: function() {
    },
    onbtnexportCsv: function() {
        var search_value = Ext.getCmp('rechecher').getValue();
        var liste_param = "&search_value=" + search_value;
        var extension = "csv";
//        window.location = '../MigrationServlet?table_name=TABLE_GROSSISTE' + "&extension=" + extension + "&liste_param=" + liste_param; // a revoir apres
        window.location = '../MigrationServlet?table_name=TABLE_GROSSISTE' + "&extension=" + extension;
    },
    onbtnexportExcel: function() {
        var search_value = Ext.getCmp('rechecher').getValue();
        var liste_param = "&search_value=" + search_value;
        var extension = "xls";
//        window.location = '../MigrationServlet?table_name=TABLE_GROSSISTE' + "&extension=" + extension + "&liste_param=" + liste_param; // a revoir apres
        window.location = '../MigrationServlet?table_name=TABLE_GROSSISTE' + "&extension=" + extension;
    },
    onPrintClick: function() {
        var chaine = location.pathname;
        var reg = new RegExp("[/]+", "g");
        var tableau = chaine.split(reg);
        var sitename = tableau[1];
        var linkUrl = url_services_pdf_grossiste + '?search_value=' + Ext.getCmp('rechecher').getValue();
        testextjs.app.getController('App').onGeneratePdfFile(linkUrl);



    },
    onAddClick: function() {

        new testextjs.view.configmanagement.grossiste.action.add({
            odatasource: "",
            parentview: this,
            mode: "create",
            titre: "Ajouter Grossiste"
        });
    },
    onEditClick: function(grid, rowIndex) {
        var rec = grid.getStore().getAt(rowIndex);


        new testextjs.view.configmanagement.grossiste.action.add({
            odatasource: rec.data,
            parentview: this,
            mode: "update",
            titre: "Modification Grossiste  [" + rec.get('str_LIBELLE') + "]"
        });

    },
    onManageClick: function(grid, rowIndex) {
        var rec = grid.getStore().getAt(rowIndex);

        new testextjs.view.configmanagement.grossiste.action.grossisteview({
            odatasource: rec.data,
            parentview: this,
            mode: "manageGrossiste",
            titre: "Mouvement Grossiste  [" + rec.get('str_LIBELLE') + "]"
        });

    },
    onRemoveClick: function(grid, rowIndex) {
        PrestigeConfirmation.ligne('Message', 'Confirmer la suppresssion', function () {
                        var rec = grid.getStore().getAt(rowIndex);
                        testextjs.app.getController('App').ShowWaitingProcess();
                        Ext.Ajax.request({
                            url: url_services_transaction_grossiste + 'delete',
                            params: {
                                lg_GROSSISTE_ID: rec.get('lg_GROSSISTE_ID')
                            },
                            success: function(response)
                            {
                                testextjs.app.getController('App').StopWaitingProcess();
                                var object = Ext.JSON.decode(response.responseText, false);
                                if (object.success == "0") {
                                    Ext.MessageBox.alert('Error Message', object.errors);
                                    return;
                                } else {
                                    Ext.MessageBox.alert('Confirmation', object.errors);
                                    grid.getStore().reload();
                                }

                            },
                            failure: function(response)
                            {
                                testextjs.app.getController('App').StopWaitingProcess();
                                var object = Ext.JSON.decode(response.responseText, false);
                                //  alert(object);

                                console.log("Bug " + response.responseText);
                                Ext.MessageBox.alert('Error Message', response.responseText);

                            }
                        });
                        return;
                    });


    },
    onRechClick: function() {
        // extraParam persistant : la recherche est conservee quand on change de page
        var val = Ext.getCmp('rechecher');
        var store = this.getStore();
        store.getProxy().setExtraParam('search_value', val.getValue());
        store.loadPage(1);
    },
    onToggleStatutClick: function (grid, rowIndex) {
        // En vue normale on desactive ; en vue 'Desactives' on reactive
        var enDesactives = Ext.getCmp('BT_GROSSISTE_VOIR_DESACTIVES')
                && Ext.getCmp('BT_GROSSISTE_VOIR_DESACTIVES').pressed;
        var actif = enDesactives ? true : false;
        var rec = grid.getStore().getAt(rowIndex);
        PrestigeConfirmation.ligne('Message', (actif ? 'R&eacute;activer' : 'D&eacute;sactiver') + ' le grossiste <br><b>'
                + rec.get('str_LIBELLE') + '</b> ?', function () {
                        testextjs.app.getController('App').ShowWaitingProcess();
                        Ext.Ajax.request({
                            url: url_services_rest_grossiste + 'toggle-statut',
                            method: 'POST',
                            params: {
                                lg_GROSSISTE_ID: rec.get('lg_GROSSISTE_ID'),
                                actif: actif
                            },
                            success: function (response) {
                                testextjs.app.getController('App').StopWaitingProcess();
                                var object = Ext.JSON.decode(response.responseText, false);
                                if (object.success == "0") {
                                    Ext.MessageBox.alert('Error Message', object.errors);
                                    return;
                                }
                                Ext.MessageBox.alert('Confirmation', object.errors);
                                grid.getStore().reload();
                            },
                            failure: function (response) {
                                testextjs.app.getController('App').StopWaitingProcess();
                                console.log("Bug " + response.responseText);
                                Ext.MessageBox.alert('Error Message', response.responseText);
                            }
                        });
                    });
    }

});