/* global Ext */

var url_services_data_retourfournisseur_list = '../webservices/commandemanagement/retourfournisseur/ws_data.jsp';
var url_services_transaction_retourfournisseur = '../webservices/commandemanagement/retourfournisseur/ws_transaction.jsp?mode=';
var url_services_data_grossiste = '../webservices/configmanagement/grossiste/ws_data.jsp';
var url_services_pdf_retourfournisseur = '../api/v1/editions/retour-fournisseur/';
var url_services_data_famille_select_dovente = '../webservices/sm_user/famille/ws_data_jdbc.jsp';
var Me;
var valdatedebut = "";
var valdatefin = "";
//var store_retourfournisseur;
//var val;
var LaborexWorkFlow;
var store_famille_dovente = null;
Ext.util.Format.decimalSeparator = ',';
Ext.util.Format.thousandSeparator = '.';
function amountformat(val) {
    return Ext.util.Format.number(val, '0,000.');
}

Ext.define('testextjs.view.commandemanagement.retourfournisseur.retourFrsManager', {
    extend: 'Ext.grid.Panel',
    xtype: 'retourfrsmanager',
    requires: ['testextjs.view.commandemanagement.retourfournisseur.RetourFournisseurFenetre'],
    id: 'retourfrsmanagerID',
    frame: true,
//    collapsible: true,
    animCollapse: false,
    title: 'Liste des retours fournisseurs',
//    iconCls: 'icon-grid',
    plain: true,
    maximizable: true,
//    tools: [{type: "pin"}],
    closable: false,
    plugins: [{
            ptype: 'rowexpander',
            rowBodyTpl: new Ext.XTemplate(
                    '<p> {str_FAMILLE_ITEM}</p>',
                    {
                        formatChange: function (v) {
                            var color = v >= 0 ? 'green' : 'red';
                            return '<span style="color: ' + color + ';">' + Ext.util.Format.usMoney(v) + '</span>';
                        }
                    })
        }],
    initComponent: function () {

        url_services_data_retourfournisseur_list = '../webservices/commandemanagement/retourfournisseur/ws_data.jsp';

        Me = this;
        /* plan du 08/12, point 10 : l'icone « Annuler » n'apparait qu'avec le droit P_ANNULER_RETOUR_FRS */
        Me.droitsAnnulation = {};
        Ext.Ajax.request({url: '../api/v1/annulation-stock/droits', method: 'GET',
            success: function (r) {
                var o = Ext.decode(r.responseText, true) || {};
                Me.droitsAnnulation = o.success ? o : {};
                if (!Me.isDestroyed && Me.getView()) {
                    Me.getView().refresh();
                }
            }});

        var itemsPerPage = 20;
        var store_grossiste = new Ext.data.Store({
            model: 'testextjs.model.Grossiste',
            pageSize: itemsPerPage,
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

        var store_retourfournisseur = new Ext.data.Store({
            model: 'testextjs.model.RetourFournisseur',
            pageSize: 9999,
            autoLoad: true,
            proxy: {
                type: 'ajax',
                url: '../api/v1/produit/retours-data',
                reader: {
                    type: 'json',
                    root: 'results',
                    totalProperty: 'total'
                },
                timeout: 180000
            }

        });

        Ext.apply(this, {
//            width: 1200,
            width: '98%',
            height: 580,
            store: store_retourfournisseur,
            columns: [
                {
                    header: 'lg_RETOUR_FRS_ID',
                    dataIndex: 'lg_RETOUR_FRS_ID',
                    hidden: true,
                    flex: 1/*,
                     editor: {
                     allowBlank: false
                     }*/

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
                    header: 'Ref. Retour',
                    dataIndex: 'str_REF_RETOUR_FRS',
                    flex: 1
                },
                {
                    header: 'Grossiste',
                    dataIndex: 'str_GROSSISTE_LIBELLE',
                    flex: 1
                },
                {
                    header: 'N° BL',
                    dataIndex: 'str_REF_LIVRAISON',
                    flex: 1
                },
                {
                    header: 'Date',
                    dataIndex: 'dt_CREATED',
                    flex: 1
                },
                {
                    header: 'Date d\'Entr&eacute;e',
                    dataIndex: 'DATEBL',
                    flex: 1
                },
                // int_LINE
                {
                    header: 'Montant',
                    dataIndex: 'MONTANTRETOUR',
                    align: 'right',
                    renderer: amountformat,
                    flex: 1
                },
                {
                    /* retours du 13/10 (point 1) : un retour en attente n'est pas encore sorti du stock */
                    header: 'État',
                    dataIndex: 'str_STATUT',
                    itemId: 'colEtatRetour',
                    width: 150,
                    renderer: function (v, m, r) {
                        /* transmission du 07/11 : Refuse (motif, auteur et date dans l'infobulle), Abandonne */
                        var manquants = r.get('sansSortieStock')
                                ? '<br><span class="retour-manquants" style="font-size:11px;color:#5b6b7b">Manquants · sans sortie de stock</span>' : '';
                        if (v === 'is_Refused') {
                            var tip = 'Refusé' + (r.get('refusLe') ? ' le ' + r.get('refusLe') : '') + (r.get('refusPar') ? ' par ' + r.get('refusPar') : '')
                                    + ' : ' + (r.get('motifRefus') || '');
                            m.tdAttr = 'data-qtip="' + Ext.String.htmlEncode(Ext.String.htmlEncode(tip)) + '"';
                            return '<span class="retour-refuse" style="display:inline-block;padding:1px 8px;border-radius:9px;background:#fdecea;color:#8a1c12;font-weight:600">Refusé</span>' + manquants;
                        }
                        /* partie 2 de la demande 59 : auteur et date de l'etat en infobulle, pour un retour abandonne ou valide aussi */
                        var tipEtat = function (libelle) {
                            m.tdAttr = 'data-qtip="' + Ext.String.htmlEncode(Ext.String.htmlEncode(libelle + (r.get('dateEtat') ? ' le ' + r.get('dateEtat') : '')
                                    + (r.get('auteur') ? ' par ' + r.get('auteur') : '') + (r.get('motifRefus') ? ' : ' + r.get('motifRefus') : ''))) + '"';
                        };
                        /* plan du 08/12, point 10 : retour valide puis annule (stock rendu) : qui, quand, pourquoi */
                        if (v === 'cancel') {
                            m.tdAttr = 'data-qtip="' + Ext.String.htmlEncode(Ext.String.htmlEncode('Annulé' + (r.get('dateEtat') ? ' le ' + r.get('dateEtat') : '')
                                    + (r.get('auteur') ? ' par ' + r.get('auteur') : '') + (r.get('motifAnnulation') ? ' : ' + r.get('motifAnnulation') : '')
                                    + ' · stock rendu')) + '"';
                            return '<span class="retour-annule" style="color:#8a1c12;text-decoration:line-through">Annulé</span>' + manquants;
                        }
                        if (v === 'is_Abandoned') {
                            tipEtat('Abandonné');
                            return '<span class="retour-abandonne" style="color:#6b7785">Abandonné</span>' + manquants;
                        }
                        if (v === 'is_Waiting' && r.get('attentePar')) {
                            m.tdAttr = 'data-qtip="' + Ext.String.htmlEncode(Ext.String.htmlEncode('Mis en attente le ' + (r.get('attenteLe') || '') + ' par ' + r.get('attentePar')
                                    + (r.get('nombreRefus') ? ' (déjà refusé ' + r.get('nombreRefus') + ' fois)' : ''))) + '"';
                        }
                        if (v === 'enable' && r.get('auteur')) {
                            tipEtat('Validé');
                        }
                        return (v === 'is_Waiting'
                                ? '<span class="retour-attente" style="display:inline-block;padding:1px 8px;border-radius:9px;background:#fff3cd;color:#8a5a00;font-weight:600">En attente de validation</span>'
                                : '<span style="color:#17987e">Validé</span>') + manquants;
                    }
                },
                {
                    header: 'Reponse',
                    dataIndex: 'str_REPONSE_FRS',
                    flex: 1
                },
                {
                    header: 'Commentaire',
                    dataIndex: 'str_COMMENTAIRE',
                    flex: 1
                },
                {
                    header: 'Opérateur',
                    dataIndex: 'lg_USER_ID',
                    flex: 1
                },
                {
                    xtype: 'actioncolumn',
                    width: 30,
                    sortable: false,
                    hidden: true,
                    menuDisabled: true,
                    items: [{
                            icon: 'resources/images/icons/fam/folder_go.png',
                            tooltip: 'Commander',
                            scope: this,
                            handler: this.onPasseRetourFournisseurClick,
                            getClass: function (value, metadata, record) {
                                if (record.get('str_STATUT') == "enable") {  //read your condition from the record
                                    return ''; //affiche l'icone
                                } else {
                                    return 'x-hide-display'; //cache l'icone
                                }
                            }
                        }]
                },
                {
                    xtype: 'actioncolumn',
                    /* retours du 10/12 (point 3) : 130 px coupaient « Imprimer » au bord droit. Au style des boutons
                     * d'icone, la colonne demande 148 px (ouvrir 28, gardee meme masquee, reponse 16, supprimer 28,
                     * imprimer 28, trois separateurs de 16) plus la marge de la cellule */
                    width: 172,
                    sortable: false,
                    menuDisabled: true,
                    items: [{
                            icon: 'resources/images/icons/fam/page_white_edit.png',
                            tooltip: 'Ouvrir le retour (le modifier, le valider)',
                            scope: this,
                            handler: this.onManageDetailsClick,
                            getClass: function (value, metadata, record) {
                                /* transmission du 07/11 : un retour refuse s'ouvre pour etre corrige (auteur ou valideur) */
                                if (record.get('str_STATUT') == "is_Process" || record.get('str_STATUT') == "is_Waiting"
                                        || (record.get('str_STATUT') === 'is_Refused' && record.get('peutCorriger'))) {  //read your condition from the record
                                    return ''; //affiche l'icone
                                } else {
                                    return 'x-hide-display'; //cache l'icone
                                }
                            }
                        }, '-',
                        {
                            icon: 'resources/images/icons/fam/response-16.png',
                            tooltip: 'Saisir la réponse du fournisseur (quantités acceptées en avoir)',
                            scope: this,
                            handler: this.Response,
                            getClass: function (value, metadata, record) {
                                /* la reponse du fournisseur suit la validation : rien a saisir sur un retour en attente */
                                if (!record.get('closed') && record.get('str_STATUT') === 'enable') {  //read your condition from the record
                                    return ''; //affiche l'icone
                                } else {
                                    return 'x-hide-display'; //cache l'icone
                                }
                            }
                        }, '-', {

                            scope: this,

                            getClass: function (value, metadata, record) {

                                /* retours du 10/10 : sans le droit de suppression, l'icone est masquee (plus de cadenas) */
                                /* plan du 08/12, point 10 : seul un retour pas encore sorti du stock se supprime ; un
                                   retour valide s'annule (icone suivante), un retour annule ou abandonne ne bouge plus */
                                return record.get('BTNDELETE') && Me.retourSupprimable(record) ? 'unpaid' : 'x-hide-display';
                            }, getTip: function (v, meta, rec) {

                                if (rec.get('BTNDELETE')) {
                                    return 'Supprimer';
                                } else
                                {
                                    // return ' ';
                                }
                            },
                            handler: this.onRemoveClick
                        }, '-',
                        {
                            /* plan du 08/12, point 10 : annuler un retour valide rend le stock (mouvement inverse) */
                            icon: 'resources/images/icons/fam/annuler_mouvement.svg',
                            tooltip: 'Annuler le retour (le stock est rendu ; motif obligatoire)',
                            scope: this,
                            handler: this.onAnnulerRetourClick,
                            getClass: function (value, metadata, record) {
                                return record.get('str_STATUT') === 'enable' && Me.droitsAnnulation.retour
                                        ? 'retour-annuler' : 'x-hide-display';
                            }
                        }, '-',
                        {
                            icon: 'resources/images/icons/fam/printer.png',
                            tooltip: 'Imprimer le retour',
                            scope: this,
                            handler: this.onPrintClick,
                            getClass: function (value, metadata, record) {
                                if (record.get('str_STATUT') === "enable") {  //read your condition from the record
                                    if (record.get('BTNDELETE'))
                                        return '';
                                    else
                                        return 'lock';
                                } else {
                                    return 'x-hide-display'; //cache l'icone
                                }
                            }
                        }




                    ]
                }

            ],
            selModel: {
                selType: 'cellmodel'
            },
            /* retour du 04/12 : la barre unique depassait la largeur (« Imprimer », « Export Excel » et « Creer
               inventaire » coupes et caches a droite des 1366 px) ; elle passe sur deux lignes : creation et filtres,
               puis periode, recherche et actions, toujours visibles, sans defilement horizontal */
            dockedItems: [{xtype: 'toolbar', dock: 'top', itemId: 'barreFiltres', items: [
                {
                    text: 'NOUVEAU RETOUR',
                    tooltip: 'Créer un retour fournisseur (à partir d\'un BL)',
                    scope: this,
                    handler: this.onAddClick,
                    cls: 'btn-primaryb'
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
                    minChars: 2,
                    flex: 1,
                    emptyText: 'Sélectionner grossiste...',
                    tooltip: 'Grossiste des retours à afficher',
                    listeners: {
                        select: function (cmp) {
                            Me.onRechClick();
                        }
                    }

                },
                /* demande du 29/10 (point 1) : filtre utilisateur (celui enregistre sur le retour) */
                {
                    xtype: 'combobox',
                    id: 'retourFrsUtilisateur',
                    itemId: 'filtreUtilisateur',
                    flex: 1,
                    margins: '0 0 0 5',
                    store: Ext.create('Ext.data.Store', {model: 'testextjs.model.caisse.User', pageSize: 999, autoLoad: false,
                        proxy: {type: 'ajax', url: '../api/v1/common/users', reader: {type: 'json', root: 'data', totalProperty: 'total'}}}),
                    valueField: 'lgUSERID',
                    displayField: 'fullName',
                    queryMode: 'remote',
                    minChars: 2,
                    typeAhead: true,
                    emptyText: 'Tous les utilisateurs',
                    tooltip: 'Retours d\'un utilisateur',
                    listeners: {
                        select: function () {
                            Me.onRechClick();
                        },
                        change: function (c, v) {
                            if (!v) {
                                Me.onRechClick();
                            }
                        }
                    }
                },
                      {
                            xtype: 'combo',
                            emptyText: 'Filtre',
                            tooltip: 'Retours avec ou sans réponse du fournisseur',
                            labelWidth: 1,
                            flex: 1,
                            editable: false,
                            id: 'filtre',
                            valueField: 'ID',
                            displayField: 'VALUE',
                            value: 'ALL',
                            store: Ext.create("Ext.data.Store", {
                                fields: ["ID", "VALUE"],

                                data: [{'ID': "NOT", "VALUE": "SANS REPONSE"},
                                    {'ID': "WITH", "VALUE": "AVEC REPONSE"},
                                
                                    {'ID': "ALL", "VALUE": "Tous"}

                                ]
                            })
                        },
                /* transmission du 07/11 : filtre par etat (la pastille du menu ouvre la liste sur « En attente ») */
                {
                    xtype: 'combo',
                    id: 'retourFrsEtat',
                    tooltip: 'État des retours affichés',
                    flex: 1,
                    editable: false,
                    valueField: 'ID',
                    displayField: 'VALUE',
                    value: '',
                    store: Ext.create('Ext.data.Store', {
                        fields: ['ID', 'VALUE'],
                        data: [{ID: '', VALUE: 'Tous les états'}, {ID: 'ATTENTE', VALUE: 'En attente de validation'},
                            {ID: 'REFUSE', VALUE: 'Refusés'}, {ID: 'VALIDE', VALUE: 'Validés'}, {ID: 'ABANDONNE', VALUE: 'Abandonnés'},
                            {ID: 'ANNULE', VALUE: 'Annulés'}]
                    }),
                    listeners: {
                        select: function () {
                            Me.onRechClick();
                        }
                    }
                }
            ]}, {xtype: 'toolbar', dock: 'top', itemId: 'barreActions', items: [
                {
                    xtype: 'datefield',
                    id: 'datedebut',
                    emptyText: 'Date debut',
                    submitFormat: 'Y-m-d',
                    maxValue: new Date(),
                    value: new Date(),
                    width: 125,
                    format: 'd/m/Y',
                    listeners: {
                        'change': function (me) {
                           
                            valdatedebut = me.getSubmitValue();
                        }
                    }
                }, '-', {
                    xtype: 'datefield',
                    id: 'datefin',
                    emptyText: 'Date fin',
                    maxValue: new Date(),
                    value: new Date(),
                    width: 125,
                    submitFormat: 'Y-m-d',
                    format: 'd/m/Y',
                    listeners: {
                        'change': function (me) {
                          
                            valdatefin = me.getSubmitValue();
                        }
                    }
                }, '-',
                {
                    xtype: 'textfield',
                    id: 'rechecher',
                    name: 'suggestion',
                    emptyText: 'Produit, n° BL, réf.',
                    flex: 1,
                    minWidth: 160,
                    /* plan du 09/11, point 4 : recherche « contient », aussi par n° de BL et reference du retour */
                    tooltip: 'Une partie du CIP, de l’EAN ou du nom du produit retourné, ou du n° de BL, ou de la référence du retour (Entrée pour rechercher)',
                    listeners: {
                        'render': function (cmp) {
                            cmp.getEl().on('keypress', function (e) {
                                if (e.getKey() === e.ENTER) {
                                    /* plan du 09/11, point 4 : l'ecran du champ (Me est partage avec d'autres ecrans) */
                                    cmp.up('retourfrsmanager').onRechClick();

                                }
                            });
                        }
                    }
                }, '',
                {
                    text: 'rechercher',
                    tooltip: 'Rechercher les retours (grossiste, filtre, période, produit)',
                    scope: this,
                    handler: this.onRechClick
                }, '->',
                {
                    text: 'Imprimer',
                    iconCls: 'ic7 ic7-imprimer' /* plan du 17/12, point 4 */,
                    tooltip: 'Imprimer la liste des retours affichés (PDF)',
                    scope: this,
                    handler: this.printLitToPDF
                }, '',
                {
                    text: 'Export Excel',
                    tooltip: 'Exporter les produits des retours affiches (avec le N° de BL)',
                    scope: this,
                    handler: this.exportToExcel
                }, '',
                {
                    text: 'Creer inventaire',
                    iconCls: 'addicon',
                    tooltip: 'Creer un inventaire avec les produits des retours affiches',
                    scope: this,
                    handler: this.onCreateInventaire
                }
            ]}],
            bbar: {
                xtype: 'pagingtoolbar',
                pageSize: 9999,
                store: store_retourfournisseur,
                displayInfo: true,
                plugins: new Ext.ux.ProgressBarPager(),
                listeners: {
                    beforechange: function (page, currentPage) {
                        var myProxy = this.store.getProxy();
                        myProxy.params = {
                            dtStart: null,
                            query: null,
                            dtEnd: null,
                            fourId: null,
                            filtre:null
                        };

                        var query = Ext.getCmp('rechecher').getValue();
                           var filtre = Ext.getCmp('filtre').getValue();
                        var dtStart = Ext.getCmp('datedebut').getSubmitValue();
                        var dtEnd = Ext.getCmp('datefin').getSubmitValue();
                        var fourId = Ext.getCmp('lg_GROSSISTE_ID').getValue();
                        myProxy.setExtraParam('dtStart', dtStart);
                        myProxy.setExtraParam('dtEnd', dtEnd);
                        myProxy.setExtraParam('userId', Ext.getCmp('retourFrsUtilisateur') ? (Ext.getCmp('retourFrsUtilisateur').getValue() || '') : '');
                        myProxy.setExtraParam('fourId', fourId);
                        myProxy.setExtraParam('query', query);
                         myProxy.setExtraParam('filtre', filtre);
                        myProxy.setExtraParam('etat', Ext.getCmp('retourFrsEtat') ? (Ext.getCmp('retourFrsEtat').getValue() || '') : '');

                    }

                }
            }
        });

        this.callParent();

    },

    onManageDetailsClick: function (grid, rowIndex) {
        var rec = grid.getStore().getAt(rowIndex);
        this.ouvrirRetour(rec.get('lg_RETOUR_FRS_ID'));
    },
    /* 28/12 : le retour se prepare dans une fenetre au-dessus de la liste (demande) ; la liste garde ses criteres */
    ouvrirRetour: function (id) {
        var liste = this;
        Ext.create('testextjs.view.commandemanagement.retourfournisseur.RetourFournisseurFenetre', {
            retourId: id || null,
            apres: function () {
                if (!liste.isDestroyed) {
                    liste.onRechClick();
                }
            }
        }).show();
    },
    onAddClick: function () {
        this.ouvrirRetour(null);
    },
    onPrintClick: function (grid, rowIndex) {

        var rec = grid.getStore().getAt(rowIndex);
        var chaine = location.pathname;
        var reg = new RegExp("[/]+", "g");
        var tableau = chaine.split(reg);
        var sitename = tableau[1];
        var linkUrl = url_services_pdf_retourfournisseur + encodeURIComponent(rec.get('lg_RETOUR_FRS_ID'));
        window.open(linkUrl);
//        testextjs.app.getController('App').onLunchPrinter(linkUrl);
    },
    onPasseRetourFournisseurClick: function (grid, rowIndex) {
        PrestigeConfirmation.ligne('Message', 'Confirmer la transformation en commande', function () {
                        var rec = grid.getStore().getAt(rowIndex);
                        Ext.Ajax.request({
                            url: url_services_transaction_retourfournisseur + 'passeretourfournisseur',
                            params: {
                                lg_RETOUR_FRS_ID: rec.get('lg_RETOUR_FRS_ID'),
                                str_STATUT: rec.get('str_STATUT')
                            },
                            success: function (response)
                            {
                                var object = Ext.JSON.decode(response.responseText, false);
                                if (object.success == "0") {
                                    Ext.MessageBox.alert('Error Message', object.errors);
                                    return;
                                } else {
                                    Ext.MessageBox.alert('Confirmation', object.errors);
                                    grid.getStore().reload();
                                }

                            },
                            failure: function (response)
                            {

                                var object = Ext.JSON.decode(response.responseText, false);
                                //  alert(object);

                                console.log("Bug " + response.responseText);
                                Ext.MessageBox.alert('Error Message', response.responseText);

                            }
                        });
                    });


        //alert('Commande passee avec succes');



    },
    /* plan du 08/12, point 10 : un retour qui n'est pas encore sorti du stock (en saisie, en attente, refuse) */
    retourSupprimable: function (rec) {
        var st = rec.get('str_STATUT');
        return st === 'is_Process' || st === 'is_Waiting' || st === 'is_Refused';
    },
    /* resultat d'une suppression ou d'une annulation : avis, puis liste rechargee si c'est fait */
    finAnnulation: function (grid, rec, reponse) {
        var o = Ext.decode(reponse.responseText, true) || {};
        rec.prestigeEnCours = false;
        PrestigeToast.afficher(o.msg || (reponse.status === 403 ? 'Droit insuffisant.' : 'Échec : réessayez.'),
                {niveau: o.success ? 'ok' : 'erreur', multiligne: true});
        if (o.success) {
            grid.getStore().reload();
        }
    },
    /* plan du 08/12, point 10 : la suppression passe par l'API REST (plus par la JSP) ; confirmation dans l'icone */
    onRemoveClick: function (grid, rowIndex, colIndex, item, e) {
        var rec = grid.getStore().getAt(rowIndex);
        if (rec.get('BTNDELETE') === false || !Me.retourSupprimable(rec) || rec.prestigeEnCours) {
            return;
        }
        PrestigeConfirmation.icone(e && e.getTarget ? e.getTarget() : null, 'Supprimer ?', function () {
            if (rec.prestigeEnCours) {
                return;
            }
            rec.prestigeEnCours = true;
            Ext.Ajax.request({
                url: '../api/v1/annulation-stock/retour/' + encodeURIComponent(rec.get('lg_RETOUR_FRS_ID')),
                method: 'DELETE',
                callback: function (opt, ok, reponse) {
                    Me.finAnnulation(grid, rec, reponse);
                }
            });
        });
    },
    /* plan du 08/12, point 10 : annuler un retour valide ; motif choisi puis confirme dans le menu (pas de fenetre) */
    onAnnulerRetourClick: function (grid, rowIndex, colIndex, item, e) {
        var rec = grid.getStore().getAt(rowIndex);
        if (rec.get('str_STATUT') !== 'enable' || rec.prestigeEnCours) {
            return;
        }
        PrestigeMotifVente.choisir(e && e.getTarget ? e.getTarget() : null, {url: '../api/v1/annulation-stock/motifs',
            titre: 'Annuler le retour ' + (rec.get('str_REF_RETOUR_FRS') || '') + ' : motif', confirmer: 'Annuler le retour'},
                function (motif) {
                    if (rec.prestigeEnCours) {
                        return;
                    }
                    rec.prestigeEnCours = true;
                    Ext.Ajax.request({
                        url: '../api/v1/annulation-stock/retour/' + encodeURIComponent(rec.get('lg_RETOUR_FRS_ID')),
                        method: 'POST',
                        jsonData: {motifId: motif.motifId, commentaire: motif.commentaire},
                        callback: function (opt, ok, reponse) {
                            Me.finAnnulation(grid, rec, reponse);
                        }
                    });
                });
    },
    printLitToPDF: function () {

        var query = Ext.getCmp('rechecher').getValue();
        var dtStart = Ext.getCmp('datedebut').getSubmitValue();
        var dtEnd = Ext.getCmp('datefin').getSubmitValue();
        var fourId = Ext.getCmp('lg_GROSSISTE_ID').getValue();
           var filtre = Ext.getCmp('filtre').getValue();
        if(fourId===null || fourId===undefined ){
            fourId='';
        }
        if(filtre===null || filtre===undefined ){
            filtre='';
        }
        var linkUrl = '../DataReportingServlet?dtStart=' + dtStart + "&dtEnd=" + dtEnd + "&query=" + query + "&mode=RETOUR_FOURNISSEUR" + "&fourId=" + fourId+ "&filtre=" + filtre
                + "&userId=" + encodeURIComponent(Ext.getCmp('retourFrsUtilisateur').getValue() || '');

        window.open(linkUrl);
    },
    // Filtres actifs de la liste (memes parametres que le chargement de la grille)
    getActiveFilters: function () {
        return {
            dtStart: Ext.getCmp('datedebut').getSubmitValue() || '',
            dtEnd: Ext.getCmp('datefin').getSubmitValue() || '',
            fourId: Ext.getCmp('lg_GROSSISTE_ID').getValue() || '',
            filtre: Ext.getCmp('filtre').getValue() || '',
            query: Ext.getCmp('rechecher').getValue() || '',
            userId: Ext.getCmp('retourFrsUtilisateur') ? (Ext.getCmp('retourFrsUtilisateur').getValue() || '') : ''
        };
    },
    exportToExcel: function () {
        var filters = this.getActiveFilters(), etat = Ext.getCmp('retourFrsEtat');
        /* partie 2 de la demande 59 : l'export suit le filtre d'etat de la liste (TOUS : la liste par defaut) */
        filters.etat = (etat && etat.getValue()) || 'TOUS';
        window.open('../api/v1/retourfournisseur/export-excel?' + Ext.Object.toQueryString(filters));
    },
    onCreateInventaire: function () {
        var me = this, filters = me.getActiveFilters();
        var progress = Ext.MessageBox.wait('Veuillez patienter . . .', 'Controle des produits');
        Ext.Ajax.request({
            url: '../api/v1/retourfournisseur/produits/count',
            method: 'GET',
            params: filters,
            success: function (resp) {
                progress.hide();
                var r = Ext.JSON.decode(resp.responseText, true);
                var count = (r && r.count) ? r.count : 0;
                if (count === 0) {
                    Ext.MessageBox.alert('Message', 'Aucun produit dans les retours fournisseur affiches.');
                    return;
                }
                Ext.MessageBox.confirm('Confirmation',
                        'Vous allez creer un inventaire contenant <b>' + count
                        + '</b> produit(s) distinct(s) des retours affiches.<br/>Confirmez-vous ?',
                        function (btn) {
                            if (btn !== 'yes') {
                                return;
                            }
                            var prog = Ext.MessageBox.wait('Veuillez patienter...', 'Creation de l\'inventaire');
                            Ext.Ajax.request({
                                // filtres en query string : le endpoint lit des @QueryParam
                                url: '../api/v1/retourfournisseur/create-inventaire?'
                                        + Ext.Object.toQueryString(filters),
                                method: 'POST',
                                timeout: 600000,
                                success: function (response) {
                                    prog.hide();
                                    var res = Ext.JSON.decode(response.responseText, true);
                                    if (res && res.success) {
                                        Ext.MessageBox.alert('Inventaire',
                                                'Inventaire cree.<br/>Produits en compte : <b>' + (res.count || 0) + '</b>');
                                    } else {
                                        Ext.MessageBox.alert('Erreur',
                                                (res && res.message) ? res.message : "La creation de l'inventaire a echoue.");
                                    }
                                },
                                failure: function () {
                                    prog.hide();
                                    Ext.MessageBox.alert('Erreur',
                                            "La creation de l'inventaire a echoue. Aucun inventaire partiel n'a ete cree.");
                                }
                            });
                        });
            },
            failure: function () {
                progress.hide();
                Ext.MessageBox.alert('Erreur', 'Le controle du nombre de produits a echoue.');
            }
        });
    },
    onRechClick: function () {

        if (new Date(valdatedebut) > new Date(valdatefin)) {
            Ext.MessageBox.alert('Erreur au niveau date', 'La date de d&eacute;but doit &ecirc;tre inf&eacute;rieur &agrave; la date fin');
            return;
        }

        var val = Ext.getCmp('rechecher');
        var lg_GROSSISTE_ID = "";
        if (Ext.getCmp('lg_GROSSISTE_ID').getValue() !== null) {
            lg_GROSSISTE_ID = Ext.getCmp('lg_GROSSISTE_ID').getValue();
        }

        this.getStore().load({
            params: {
                /* plan du 09/11, point 4 : valeur lue au moment de la recherche (val.value retardait d'une frappe) */
                query: val.getValue(),
                fourId: lg_GROSSISTE_ID,
                filtre:Ext.getCmp('filtre').getValue(),
                dtEnd: Ext.getCmp('datefin').getSubmitValue(),
                dtStart: Ext.getCmp('datedebut').getSubmitValue(),
                userId: Ext.getCmp('retourFrsUtilisateur') ? (Ext.getCmp('retourFrsUtilisateur').getValue() || '') : '',
                etat: Ext.getCmp('retourFrsEtat') ? (Ext.getCmp('retourFrsEtat').getValue() || '') : ''
            }
        });

    },
    /*
     * Retours du 10/10 (point 7, exception voulue a la regle « pas de fenetre ») : la reponse du fournisseur se saisit
     * dans une fenetre modale au-dessus de la liste ; a la fermeture, la liste est rechargee avec les memes criteres.
     */
    Response: function (grid, rowIndex) {
        var liste = this, rec = grid.getStore().getAt(rowIndex);
        var vue = Ext.create('testextjs.view.commandemanagement.retourfournisseur.action.reponseretourfournisseur', {
            nameintern: rec.get('lg_RETOUR_FRS_ID'), titre: '', odatasource: rec.data, header: false, frame: false
        });
        var w = Ext.create('Ext.window.Window', {
            title: 'Réponse du fournisseur — retour ' + Ext.String.htmlEncode(rec.get('str_REF_RETOUR_FRS') || '')
                    + (rec.get('str_GROSSISTE_LIBELLE') ? ' · ' + Ext.String.htmlEncode(rec.get('str_GROSSISTE_LIBELLE')) : ''),
            itemId: 'fenReponseRetour', modal: true, layout: 'fit', items: [vue],
            width: Math.min(1100, Ext.getBody().getViewSize().width - 40),
            height: Math.min(640, Ext.getBody().getViewSize().height - 40),
            listeners: {
                close: function () {
                    Me = liste; // la vue de reponse reprend la variable globale Me : la liste la recupere
                    if (!liste.isDestroyed) {
                        liste.onRechClick();
                    }
                }
            }
        });
        w.show();
    }
});
