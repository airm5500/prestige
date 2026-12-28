/* global Ext */

var Me_Window;

/*
 * L'ecran de saisie de commande, retrouve sans passer par la variable globale.
 *
 * « Me_Window » est partagee par trois ecrans, et la fenetre de creation d'un produit la
 * reaffecte a la fin (« Me_Window = Oview ») - or « Oview » est elle-meme une globale, posee
 * par plus de cent cinquante fichiers. Ouvrir une sous-fenetre depuis la creation d'un produit
 * suffisait donc a faire pointer « Me_Window » ailleurs, et le premier geste suivant echouait
 * sur « Me_Window.onAddNewItem is not a function », plus aucun produit ne pouvant etre ajoute.
 *
 * On remonte desormais a l'ecran par le composant qui declenche l'evenement quand on l'a sous
 * la main, sinon par son type - il n'y en a qu'un d'ouvert a la fois. La globale ne sert plus
 * que de dernier repli.
 */
function ecranCommande(composant) {
    if (composant && composant.up) {
        var parent = composant.up('ordermanagerlist');
        if (parent) {
            return parent;
        }
    }
    return Ext.ComponentQuery.query('ordermanagerlist')[0] || Me_Window;
}
var Omode;
var ref;
var ref_final;
var famille_id_search;
var LaborexWorkFlow;
var int_montant_vente;
var int_montant_achat;
var str_STATUT;
var storerepartiteur;
var store_details_order;
Ext.util.Format.decimalSeparator = ',';
Ext.util.Format.thousandSeparator = '.';

function amountformat(val) {
    return Ext.util.Format.number(val, '0,000.');
}

Ext.define('testextjs.view.commandemanagement.order.action.add', {
    extend: 'Ext.form.Panel',
    requires: ['testextjs.view.commandemanagement.analyse.FenetrePrevision',
        'testextjs.view.commandemanagement.order.action.LotsCommande',
        'testextjs.view.commandemanagement.disponibilite.DisponibilitePharmaMl',
        'Ext.selection.CellModel',
        'Ext.grid.*',
        'Ext.form.*',
        'Ext.layout.container.Column',
        'testextjs.model.Famille',
        'testextjs.controller.LaborexWorkFlow',
        'testextjs.model.Grossiste',
        'testextjs.model.OrderDetail',
        'testextjs.view.configmanagement.famille.action.detailArticle'
    ],
    config: {
        odatasource: '',
        parentview: '',
        mode: '',
        titre: '',
        plain: true,
        maximizable: true,
        closable: false,
        nameintern: '',
        orderRef: null,
        prixAchat: null
    },
    xtype: 'ordermanagerlist',
    id: 'ordermanagerlistID',

    title: 'Modifier les informations de la commande',
    bodyStyle: 'background-color: #E5E9EC;',
    /* battement du champ actif (vp-focus-beat) : activé sur cet écran */
    cls: 'vp-focus-zone',
    bodyPadding: 5,
    layout: 'column',
    width: '97%',
    height: 'auto',
    minHeight: 570,
    initComponent: function () {
        Me_Window = this;
        /* retour du 06/12 : effet d'ajout de la vente, parametre lu des l'ouverture */
        if (window.PrestigeAjoutDiscret) {
            PrestigeAjoutDiscret.lire();
        }
        let itemsPerPage = 100;
        let itemsPerPageGrid = 10;
        famille_id_search = "";

        LaborexWorkFlow = Ext.create('testextjs.controller.LaborexWorkFlow', {});
        // Dans initComponent, l'ecran n'est pas encore rendu : « this » est la seule reference
        // sure, aucune recherche par type ne le trouverait encore.
        ref = this.getNameintern();
        if (ref === "0") {
            str_STATUT = this.getOdatasource();
        }
        ref_final = ref;
        /* « titre » etait pose sans « var » : une globale, ecrite par une quinzaine d'ecrans.
         * On la garde locale ici, l'ecran n'a aucune raison de la partager. */
        let titre = this.getTitre();
        this.prixAchat = this.getOdatasource()?.PRIX_ACHAT_TOTAL;
        this.title = titre;
        let produitStore = new Ext.data.Store({
            model: 'testextjs.model.caisse.Produit',
            pageSize: 10,
            autoLoad: false,
            proxy: {
                type: 'ajax',
                url: '../api/v1/vente/search',
                reader: {
                    type: 'json',
                    root: 'data',
                    totalProperty: 'total'
                }
            }
        });
        let store = Ext.create('testextjs.store.Search');
        /* retours du 14/12 : recherche d'article par « contient » dans la saisie de commande */
        store.getProxy().setExtraParam('mode', 'contient');
        let store_type = new Ext.data.Store({
            fields: ['str_TYPE_TRANSACTION', 'str_desc'],
            data: [

                {str_TYPE_TRANSACTION: 'PRIX_VENTE_DIFF', str_desc: 'PRIX DE VENTE BL DIFFERENT DU PRIX EN MACHINE'},
                {
                    str_TYPE_TRANSACTION: 'PRIX_VENTE_PLUS_30',
                    str_desc: 'PRIX DE VENTE BL DIFFERENT DU PRIX EN MACHINE DE 30F'
                },
                {str_TYPE_TRANSACTION: 'ALL', str_desc: 'Tous'}

            ]
        });

        storerepartiteur = new Ext.data.Store({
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
                },
                timeout: 240000
            }

        });

        store_details_order = new Ext.data.Store({
            model: 'testextjs.model.OrderDetail',
            pageSize: itemsPerPageGrid,
            autoLoad: false,
            proxy: {
                type: 'ajax',

                url: '../api/v1/commande/commande-en-cours-items',
                reader: {
                    type: 'json',
                    root: 'data',
                    totalProperty: 'total'
                },
                timeout: 180000
            },
            listeners: {
                /* plan du 08/12, point 6 : evolution de la classe ABC des produits de la page */
                load: function (s, recs, ok) {
                    if (ok && window.PrestigeAbc) {
                        window.PrestigeAbc.charger(s, 'lg_FAMILLE_ID');
                    }
                }
            }

        });
        let int_VENTE = new Ext.form.field.Display(
                {
                    xtype: 'displayfield',
                    fieldLabel: 'Valeur Vente ::',
                    labelWidth: 95,
                    name: 'int_VENTE',
                    id: 'int_VENTE',
                    fieldStyle: "color:red;font-weight:bold;font-size:1.5em",
                    margin: '0 15 0 0',
                    value: "0"
                });
        let int_ACHAT = new Ext.form.field.Display(
                {
                    xtype: 'displayfield',
                    fieldLabel: 'Valeur Achat ::',
                    labelWidth: 95,
                    name: 'int_ACHAT',
                    id: 'int_ACHAT',
                    fieldStyle: "color:red;font-weight:bold;font-size:1.5em",
                    margin: '0 15 0 0',
                    value: "0"
                });

        this.cellEditing = new Ext.grid.plugin.CellEditing({
            clicksToEdit: 1
        });
        const me = this;
        Ext.apply(me, {
            width: '98%',
            cls: 'screen-wrap',
            fieldDefaults: {
                labelAlign: 'left',
                labelWidth: 90,
                anchor: '100%',
                msgTarget: 'side'
            },
            layout: {
                type: 'vbox',
                align: 'stretch',
                padding: 10
            },
            // Pas de flex par defaut : il etait pose sur TOUS les enfants, barre de boutons
            // comprise, et les quatre zones se partageaient la hauteur en parts egales. Sur un
            // ecran plein page, les cadres du haut devenaient d'immenses cadres vides et le
            // detail de la commande etait ecrase. Les cadres du haut prennent leur hauteur
            // naturelle, le detail recoit la place restante.
            id: 'panelID',
            items: [
                {
                    xtype: 'fieldset',
                    title: 'Infos Generales',
                    collapsible: true,
                    cls: 'ig-card ig-simple',
                    defaultType: 'textfield',
                    layout: 'anchor',
                    defaults: {
                        anchor: '100%'
                    },
                    items: [
                        {
                            xtype: 'fieldcontainer',
                            layout: 'hbox',
                            combineErrors: true,
                            defaultType: 'textfield',
                            defaults: {
                                hideLabel: 'true'
                            },
                            items: [{
                                    xtype: 'combobox',
                                    fieldLabel: 'Repartiteur',
                                    allowBlank: false,
                                    name: 'Code.Rep',
                                    margin: '5 15 0 0',
                                    id: 'lgGROSSISTEID',
                                    store: storerepartiteur,
                                    valueField: 'lg_GROSSISTE_ID',
                                    displayField: 'str_LIBELLE',
                                    // typeAhead retire : pre-completait avec le premier resultat
                                    pageSize: 999,
                                    queryMode: 'remote',
                                    width: 450,
                                    emptyText: 'Choisir un repartiteur...',
                                    listeners: {
                                        afterrender: function (field) {
                                            field.focus(true, 50);
                                        },
                                        select: function (cmp) {

                                            /* Ce listener se declenche longtemps apres l'ouverture :
                                             * c'est l'ecran lui-meme qu'on interroge, pas une globale. */
                                            if (ecranCommande(cmp).estModification()) {
                                                ecranCommande(cmp).onchangeGrossiste();
                                            } else {
                                                Ext.getCmp('str_NAME').focus(true, 100, function () {
                                                    Ext.getCmp('str_NAME').selectText(0, 1);
                                                });
                                            }

                                        }
                                    }

                                },

                                int_ACHAT,
                                int_VENTE]
                        }]
                }
                ,
                {
                    xtype: 'fieldset',
                    title: 'Ajout Produit',
                    collapsible: true,
                    defaultType: 'textfield',
                    cls: 'dg-card',
                    layout: 'anchor',
                    defaults: {
                        anchor: '100%'
                    },
                    items: [
                        {
                            xtype: 'fieldcontainer',
                            fieldLabel: 'Produit',
                            layout: 'hbox',
                            combineErrors: true,
                            defaultType: 'textfield',
                            defaults: {
                                hideLabel: 'true'
                            },
                            items: [
                                {
                                    xtype: 'combobox',
                                    fieldLabel: 'Article',
                                    // id: 'str_NAME',
                                    store: produitStore,
                                    pageSize: 10,
                                    valueField: 'lgFAMILLEID',
                                    displayField: 'strNAME',
                                    width: 600,
                                    margins: '0 10 5 10',
                                    queryMode: 'remote',
                                    autoSelect: true,
                                    typeAhead: false,
                                    typeAheadDelay: 0,
                                    forceSelection: true,
                                    enableKeyEvents: true,
                                    minChars: 3,
                                    queryCaching: false,
//                                    selectOnFocus: true,
                                    hidden: true,
                                    emptyText: 'Choisir un article par Nom ou Cip...',
//                                    triggerAction: 'all',
                                    listConfig: {
                                        loadingText: 'Recherche...',
                                        emptyText: 'Pas de données trouvées.',
                                        getInnerTpl: function () {
                                            return '<tpl for="."><tpl if="intNUMBERAVAILABLE <=0"><span style="color:#17987e;font-weight:bold;"><span style="width:100px;display:inline-block;">{intCIP}</span>{strNAME} <span style="float: right;"> ( {intPRICE} )</span></span><tpl else><span style="font-weight:bold;"><span style="width:100px;display:inline-block;">{intCIP}</span>{strNAME} <span style="float: right; "> ( {intPRICE} )</span></span></tpl></tpl>';

                                        }
                                    },
                                    listeners: {
                                        select: function (cmp) {
                                            let value = cmp.getValue();
                                            let record = cmp.findRecord(cmp.valueField || cmp.displayField, value); //recupere la ligne de l'element selectionné
                                            Ext.getCmp('lg_FAMILLE_ID_VENTE').setValue(record.get('lg_FAMILLE_ID'));
                                            if (value === "0" || value === "Cliquez ici pour créer un nouvel article") {
                                                ecranCommande().onbtnaddArticle();
                                            } else {
                                                Ext.getCmp('int_QUANTITE').focus(true, 100, function () {
                                                    Ext.getCmp('int_QUANTITE').selectText(0, 1);
                                                });
                                            }
                                            Ext.getCmp('btn_detail').enable();

                                        }
                                    }

                                },
                                {
                                    xtype: 'combobox',
                                    fieldLabel: 'Article',
                                    name: 'str_NAME',
                                    id: 'str_NAME',
                                    store: store,
                                    margins: '0 10 5 10',

                                    valueField: 'CIP',
                                    displayField: 'str_DESCRIPTION',
                                    enableKeyEvents: true,
                                    pageSize: 20,
                                    // typeAhead retire : il pre-completait le champ avec le premier
                                    // resultat et la liste se retrouvait filtree sur ce seul produit
                                    width: 600,
//                                    flex:2
                                    queryMode: 'remote',
                                    minChars: 3,
                                    emptyText: 'Choisir un article par Nom ou Cip...',
                                    listConfig: {
                                        getInnerTpl: function () {
                                            return '<tpl for="."><tpl if="int_NUMBER_AVAILABLE <=0"><span style="color:#17987e;font-weight:bold;"><span style="width:100px;display:inline-block;">{CIP}</span>{str_DESCRIPTION} <span style="float: right;"> ( {int_PAF} ) <span>&nbsp;&nbsp;&nbsp;</span>  <span style="color:red;font-weight:bold;"> ( {int_NUMBER_AVAILABLE} ) </span></span></span><tpl else><span style="font-weight:bold;"><span style="width:100px;display:inline-block;">{CIP}</span>{str_DESCRIPTION} <span style="float: right; "> ( {int_PAF} )<span>&nbsp;&nbsp;&nbsp;</span>  <span style="color:red;font-weight:bold;"> ( {int_NUMBER_AVAILABLE} ) </span></span></span></tpl></tpl>';
                                        }
                                    },
                                    listeners: {
                                        /* retours du 11/10 : etiquette DataMatrix+ / QR+ d'un grossiste (ou code GS1) en cours
                                           de scan : pas de recherche par nom sur ce texte */
                                        beforequery: function (qe) {
                                            const ecran = ecranCommande(qe.combo);
                                            if (ecran.ressembleEtiquette(qe.query)) {
                                                qe.cancel = true;
                                                qe.combo.collapse();
                                                return false;
                                            }
                                            /* « scan puis quantite » (22/11) : le nom du produit pose par le scan n'est pas une
                                               recherche (elle rouvrait la liste et reprenait le curseur de la quantite) ;
                                               autre texte tape : le scan en attente est abandonne */
                                            if (ecran.scanEnAttente) {
                                                if (qe.query === ecran.scanNom) {
                                                    qe.cancel = true;
                                                    return false;
                                                }
                                                ecran.scanEnAttente = null;
                                            }
                                        },
                                        /* une recherche lancee sur les premiers caracteres du scan a pu ouvrir la liste :
                                           Entree n'y choisit rien, le scan est traite comme tel */
                                        beforeselect: function (cmp) {
                                            if (ecranCommande(cmp).ressembleEtiquette(cmp.getRawValue())) {
                                                cmp.collapse();
                                                ecranCommande(cmp).scannerEtiquette(cmp.getRawValue());
                                                return false;
                                            }
                                        },
                                        expand: function (cmp) {
                                            if (ecranCommande(cmp).ressembleEtiquette(cmp.getRawValue())) {
                                                cmp.collapse();
                                            }
                                        },
                                        specialkey: function (cmp, e) {
                                            if (e.getKey() === e.ENTER && ecranCommande(cmp).ressembleEtiquette(cmp.getRawValue())) {
                                                e.stopEvent();
                                                cmp.collapse();
                                                ecranCommande(cmp).scannerEtiquette(cmp.getRawValue());
                                            }
                                        },
                                        select: function (cmp) {
                                            let value = cmp.getValue();
                                            let record = cmp.findRecord(cmp.valueField || cmp.displayField, value); //recupere la ligne de l'element selectionné
                                            Ext.getCmp('lg_FAMILLE_ID_VENTE').setValue(record.get('lg_FAMILLE_ID'));
                                            if (value === "0" || value === "Cliquez ici pour créer un nouvel article") {
                                                ecranCommande().onbtnaddArticle();
                                            } else {
                                                Ext.getCmp('int_QUANTITE').focus(true, 100, function () {
                                                    Ext.getCmp('int_QUANTITE').selectText(0, 1);
                                                });
                                            }
                                            Ext.getCmp('btn_detail').enable();

                                        }
                                    }
                                },
                                {
                                    xtype: 'displayfield',
                                    fieldLabel: 'Id produit :',
                                    name: 'lg_FAMILLE_ID_VENTE',
                                    id: 'lg_FAMILLE_ID_VENTE',
                                    labelWidth: 120,
                                    hidden: true,
                                    fieldStyle: "color:blue;",
                                    margin: '0 15 0 0'

                                },

                                {
                                    fieldLabel: 'Quantit&eacute;',
                                    emptyText: 'Quantite',
                                    name: 'int_QUANTITE',
                                    id: 'int_QUANTITE',
                                    xtype: 'numberfield',
                                    margin: '0 15 0 10',
                                    minValue: 1,
                                    width: 75,
                                    value: 1,
                                    allowBlank: false,
                                    enableKeyEvents: true,
                                    regex: /[0-9.]/,
                                    listeners: {
                                        specialKey: function (field, e, options) {
                                            if (e.getKey() === e.ENTER) {

                                                const ecranCde = ecranCommande(field);
                                                if (ecranCde.scanEnAttente) {
                                                    /* mode « scan puis quantite » : la quantite saisie part avec l'etiquette */
                                                    ecranCde.ajouterScan(ecranCde.scanEnAttente, Ext.getCmp('int_QUANTITE').getValue());
                                                } else if (Ext.getCmp('str_NAME').getValue() !== "") {

                                                    if (Ext.getCmp('int_QUANTITE').getValue() > 0) {
                                                        ecranCde.onAddNewItem();

                                                    } else {
                                                        Ext.MessageBox.alert('Error Message', 'La quantité doit être supérieure à 0 ');
                                                    }

                                                } else {
                                                    Ext.MessageBox.alert('Error Message', 'Verifiez votre selection svp');

                                                }

                                            }
                                        }
                                    }

                                },
                                {
                                    /* Visible en permanence : avant, la creation n'apparaissait que via la
                                     * pseudo-ligne « Cliquez ici pour creer un nouvel article » de la recherche. */
                                    text: 'Cr&eacute;er un produit',
                                    id: 'btn_add_article',
                                    cls: 'btn-primaryb',
                                    iconCls: 'addicon',
                                    tooltip: 'Creer un nouveau produit (grossiste de la commande prerempli)',
                                    margins: '0 0 0 6',
                                    xtype: 'button',
                                    handler: this.onbtnaddArticle
                                },
                                {
                                    text: 'Voir infos produit',
                                    id: 'btn_detail',
                                    cls: 'btn-primary',
                                    margins: '0 0 0 6',
                                    xtype: 'button',
                                    handler: this.onbtndetail,
                                    disabled: true
                                },
                                /* retours du 11/10 : reception d'un grossiste equipe d'Etiquettage Pro ; retours du 25/10
                                   (point 8) : sur la ligne de « Voir infos produit », a droite (une ligne de gagnee) */
                                {xtype: 'radiogroup', id: 'scanMode', width: 330, columns: 2, margins: '0 0 0 14', items: [
                                        {boxLabel: 'Scan : 1 boîte par scan', name: 'scanMode', inputValue: 'UNITE', checked: true},
                                        {boxLabel: 'Scan puis quantité', name: 'scanMode', inputValue: 'QUANTITE'}
                                    ]}]
                        },
                        {
                            /* etat du dernier scan : la ligne n'apparait qu'avec un message */
                            xtype: 'container', id: 'scanEtatLigne', layout: 'hbox', margin: '0 0 4 105', hidden: true, items: [
                                {xtype: 'component', id: 'scanEtat', flex: 1, margin: '4 0 0 0', html: ''}
                            ]
                        },
                        {
                            xtype: 'container', id: 'scanCreation', hidden: true, margin: '4 0 6 105', padding: 10,
                            style: 'background:#fff8e6;border:1px solid #f0c36d;border-radius:8px',
                            layout: {type: 'vbox', align: 'stretch'},
                            items: [
                                {xtype: 'component', id: 'scanCreationTitre', html: '', margin: '0 0 6 0'},
                                {xtype: 'container', layout: 'hbox', defaults: {labelAlign: 'top', margin: '0 8 0 0'}, items: [
                                        {xtype: 'textfield', id: 'scanCip', fieldLabel: 'CIP', width: 110, allowBlank: false, maxLength: 20},
                                        {xtype: 'textfield', id: 'scanEan', fieldLabel: 'EAN', width: 130, maxLength: 20},
                                        {xtype: 'textfield', id: 'scanNom', fieldLabel: 'Désignation', flex: 1, allowBlank: false, maxLength: 100},
                                        {xtype: 'numberfield', id: 'scanPv', fieldLabel: 'Prix de vente', width: 100, minValue: 1, allowDecimals: false, allowBlank: false},
                                        {xtype: 'numberfield', id: 'scanPaf', fieldLabel: 'Prix d\'achat', width: 100, minValue: 1, allowDecimals: false, allowBlank: false, emptyText: 'à saisir'}
                                    ]},
                                {xtype: 'container', layout: 'hbox', margin: '6 0 0 0', defaults: {labelAlign: 'top', margin: '0 8 0 0'}, items: [
                                        {xtype: 'combobox', id: 'scanFamille', fieldLabel: 'Famille', width: 220, editable: false, queryMode: 'local',
                                            valueField: 'id', displayField: 'libelle', allowBlank: false,
                                            store: Ext.create('Ext.data.Store', {model: 'testextjs.model.FamilleArticle', proxy: {type: 'ajax', url: '../api/v1/common/famillearticle',
                                                    reader: {type: 'json', root: 'data', totalProperty: 'total'}}})},
                                        {xtype: 'combobox', id: 'scanEmplacement', fieldLabel: 'Emplacement', width: 180, editable: false, queryMode: 'local',
                                            valueField: 'id', displayField: 'libelle', allowBlank: false,
                                            store: Ext.create('Ext.data.Store', {model: 'testextjs.model.ZoneGeographique', pageSize: 100, proxy: {type: 'ajax', url: '../api/v1/common/emplacement',
                                                    reader: {type: 'json', root: 'data', totalProperty: 'total'}}})},
                                        {xtype: 'combobox', id: 'scanTva', fieldLabel: 'TVA', width: 140, editable: false, queryMode: 'local',
                                            valueField: 'lg_CODE_TVA_ID', displayField: 'str_NAME', allowBlank: false,
                                            store: Ext.create('Ext.data.Store', {model: 'testextjs.model.CodeTva', proxy: {type: 'ajax', url: '../api/v1/common/tvas',
                                                    reader: {type: 'json', root: 'results', totalProperty: 'total'}}})},
                                        {xtype: 'numberfield', id: 'scanQte', fieldLabel: 'Quantité', width: 80, minValue: 1, allowDecimals: false, value: 1},
                                        {xtype: 'button', id: 'scanCreer', text: 'Créer la fiche et ajouter', margin: '19 6 0 0', cls: 'btn-primary', handler: function (b) {
                                                ecranCommande(b).creerProduitScanne();
                                            }},
                                        {xtype: 'button', id: 'scanAnnuler', text: 'Annuler', margin: '19 0 0 0', handler: function (b) {
                                                ecranCommande(b).fermerCreationScan();
                                            }}
                                    ]},
                                {xtype: 'component', id: 'scanCreationEtat', margin: '6 0 0 0', html: ''}
                            ]
                        }
                    ]
                }
                ,
                {
                    xtype: 'fieldset',
                    title: 'Detail(s) Commandes',
                    collapsible: true,
                    cls: 'dg-card',
                    // seul cadre a recevoir la place restante ; minHeight garde les 370 px
                    // d'origine si l'ecran venait a etre affiche en hauteur automatique
                    flex: 1,
                    minHeight: 370,
                    defaultType: 'textfield',
                    layout: 'fit',
                    items: [
                        {
                            xtype: 'gridpanel',
                            id: 'gridpanelID',
                            cls: 'my-grid-header',
                            plugins: [this.cellEditing],
                            store: store_details_order,
                            columns: [
                                {
                                    xtype: 'rownumberer',
                                    text: '#',
                                    hidden: false,
                                    width: 40,
                                    sortable: true
                                },
                                {
                                    dataIndex: 'prixDiff',
                                    text: '',
                                    width: 40,
                                    renderer: function (v, m, r) {
                                        if (v) {
                                            m.style = 'background-color:#d9534f;';
                                        }
                                        return '';
                                    }
                                },

                                {
                                    text: 'Details Suggestion Id',
                                    flex: 1,
                                    sortable: true,
                                    hidden: true,
                                    dataIndex: 'lg_ORDERDETAIL_ID',
                                    id: 'lg_ORDERDETAIL_ID'
                                }, {
                                    text: 'Famille',
                                    flex: 1,
                                    sortable: true,
                                    hidden: true,
                                    dataIndex: 'lg_FAMILLE_ID'
                                },

                                {
                                    text: 'CIP',
                                    flex: 1,
                                    sortable: true,
                                    dataIndex: 'lg_FAMILLE_CIP'
                                },
                                /* Disponibilite PharmaML (plan d'octobre 1.2) */
                                {
                                    /* retours du 08/10 : verification de ce seul produit sur la ligne (comme en suggestion) */
                                    text: 'DISPO', itemId: 'colDispo', width: 56, sortable: false, menuDisabled: true, align: 'center',
                                    renderer: function (v, meta, record) {
                                        var e = ecranCommande();
                                        return testextjs.view.commandemanagement.disponibilite.DisponibilitePharmaMl.renduAvecVerif((e.etatDispo || {})[record.get('lg_FAMILLE_ID')], meta,
                                                e.dispoActive === false || !e.estModification());
                                    }
                                },
                                {
                                    text: 'CODE ARTICLE',
                                    flex: 1,
                                    hidden: true,
                                    sortable: true,
                                    dataIndex: 'str_CODE_ARTICLE'
                                },
                                {
                                    text: 'DESIGNATION',
                                    flex: 2.5,
                                    sortable: true,
                                    dataIndex: 'lg_FAMILLE_NAME',
                                    /* retours du 08/10 (7) : produit livre par le grossiste a la place d'un autre (EL / RL) */
                                    renderer: function (v, meta, r) {
                                        var e = ecranCommande(), s = e && e.substitutions && e.substitutions[r.get('lg_ORDERDETAIL_ID')];
                                        var t = Ext.String.htmlEncode(v || ''), c = r.get('str_CLASSE_ABC');
                                        /* plan du 21/11, point 4.5 : classe ABC de la fiche apres le nom ; rien sans classe */
                                        if (c) {
                                            t += ' <span class="classe-abc" data-classe-abc="' + Ext.String.htmlEncode(c)
                                                    + '" style="color:#2E75B6;font-weight:600">(' + Ext.String.htmlEncode(c) + ')</span>'
                                                    /* plan du 08/12, point 6 : evolution de la classe (signe, detail en info-bulle) */
                                                    + (window.PrestigeAbc ? ' ' + window.PrestigeAbc.marque(store_details_order, r.get('lg_FAMILLE_ID'), true) : '');
                                        }
                                        if (!s) {
                                            /* retours du 22/11 (lot 10, point 2) : nom complet et classe en info-bulle (noms trop longs pour la colonne) */
                                            if (v) {
                                                meta.tdAttr = 'data-qtip="' + Ext.String.htmlEncode(Ext.String.htmlEncode('DESIGNATION : ' + v + (c ? ' (classe ' + c + ')' : ''))) + '"';
                                            }
                                            return t;
                                        }
                                        meta.tdAttr = 'data-qtip="' + Ext.String.htmlEncode(Ext.String.htmlEncode('DESIGNATION : ' + (v || '') + (c ? ' (classe ' + c + ')' : '') + '. '
                                                + (s.type === 'RL' ? 'Remplaçant' : 'Équivalent')
                                                + ' livré par ' + s.grossiste + ' à la place de ' + s.produitOrigine + ' (' + s.cipOrigine + ')'
                                                + (s.retirable ? '. « Retirer » l\'enlève de la commande (avant réception).' : (s.raison ? '. Retrait impossible : ' + s.raison + '.' : '')))) + '"';
                                        /* seconde ligne de la cellule : le badge ne depend plus de la longueur du nom ; « Retirer » toujours visible */
                                        return t + '<br><span class="ligne-substitution" style="display:flex;align-items:center;gap:6px;max-width:100%">'
                                                + '<span class="badge-substitution" data-substitution="' + Ext.String.htmlEncode(s.id) + '" style="flex:0 1 auto;min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;'
                                                + 'padding:0 7px;border-radius:9px;font-size:10.5px;font-weight:600;color:#8a5a00;background:#fdf0d2">Remplace ' + Ext.String.htmlEncode(s.produitOrigine) + '</span>'
                                                + (s.retirable ? '<a href="#" class="retirer-substitution" data-retirer-substitution="' + Ext.String.htmlEncode(s.id)
                                                        + '" style="flex:0 0 auto;font-size:11px;font-weight:600;color:#b42318">Retirer</a>' : '') + '</span>';
                                    }
                                },
                                /* demande du 27/12 : TVA de la fiche du produit, pour reperer une erreur des la saisie */
                                {
                                    text: 'TVA', itemId: 'colTva', width: 58, align: 'right', sortable: true, dataIndex: 'int_TVA',
                                    renderer: function (v, meta, rec) {
                                        var fichier = rec ? rec.get('tvaFichier') : null, change = fichier !== null && fichier !== undefined, fiche = v;
                                        if (change) {
                                            v = fichier;
                                        }
                                        var vide = v === null || v === undefined || v === '', brut = store_details_order.getProxy().getReader().rawData;
                                        var clic = !!(brut && brut.tvaModifiable);
                                        if (vide || clic || change) {
                                            meta.tdAttr = 'data-qtip="' + (change ? 'Fichier du grossiste : ' + fichier + ' % ; fiche du produit : ' + (fiche === null || fiche === undefined || fiche === '' ? 'aucun taux' : fiche + ' %') + '. La fiche prendra le taux du fichier à la création du BL.' : vide ? 'Aucun taux de TVA sur la fiche du produit.' : 'TVA de la fiche du produit.')
                                                    + (clic ? ' Cliquez pour la corriger.' : '') + '"';
                                        }
                                        return '<span' + (clic ? ' data-corriger-tva="1"' : '') + ' style="' + (vide ? 'color:#b42318;font-weight:600' : (v > 0 ? 'color:#8a5a00;font-weight:600' : 'color:#5a6b7d'))
                                                + (clic ? ';cursor:pointer;border-bottom:1px dashed' : '') + '">' + (vide ? '?' : v + ' %') + (change ? ' <b data-tva-fichier="1">↻</b>' : '') + '</span>';
                                    }
                                },
                                {
                                    text: 'STOCK',
                                    flex: 0.5,
                                    sortable: true,
                                    renderer: function (value) {
                                        return '<span style="color:purple; font-weight:bold; font-size:1em;">' + amountformat(value) + '</span>';
                                    },
                                    dataIndex: 'lg_FAMILLE_QTE_STOCK',
                                    align: 'right'
                                },

                                {
                                    text: 'PV.MACHINE',
                                    flex: 1,
//                                    hidden: true,
                                    align: 'right',
                                    sortable: true,
                                    dataIndex: 'int_PRICE_MACHINE',
                                    renderer: function (value) {
                                        return '<span style="color:black; font-weight:bold; font-size:1em;">' + amountformat(value) + '</span>';
                                    }

                                },

                                {
                                    text: 'PV IMPORT',
                                    flex: 1,
                                    sortable: true,
                                    align: 'right',
                                    dataIndex: 'lg_FAMILLE_PRIX_VENTE',
                                    renderer: function (value) {
                                        return '<span style="color:blue; font-weight:bold; font-size:1em;">' + amountformat(value) + '</span>';
                                    },
                                    editor: {
                                        xtype: 'numberfield',
                                        minValue: 1,
                                        allowBlank: false,
                                        regex: /[0-9.]/,
                                        selectOnFocus: true,
                                        hideTrigger: true


                                    }

                                },
                                {
                                    text: 'PA.MACHINE',
                                    flex: 1,
                                    align: 'right',
                                    sortable: true,
                                    dataIndex: 'lg_FAMILLE_PRIX_ACHAT',
                                    renderer: function (value) {
                                        return '<span style="color:black; font-weight:bold; font-size:1em;">' + amountformat(value) + '</span>';
                                    }

                                },
                                {
                                    text: 'PA.IMPORT',
                                    flex: 1,
                                    sortable: true,
                                    align: 'right',
                                    dataIndex: 'int_PAF',
                                    renderer: function (value) {
                                        return '<span style="color:blue; font-weight:bold; font-size:1em;">' + amountformat(value) + '</span>';
                                    },
                                    editor: {
                                        xtype: 'numberfield',
                                        minValue: 1,
                                        allowBlank: false,
                                        regex: /[0-9.]/,
                                        selectOnFocus: true,
                                        hideTrigger: true
                                    }
                                },
                                {
                                    text: 'PRIX TIPS',
                                    flex: 1,
                                    sortable: true,
                                    hidden: true,
                                    align: 'right',
                                    renderer: amountformat,
                                    dataIndex: 'int_PRIX_REFERENCE',
                                    editor: {
                                        xtype: 'numberfield',
                                        minValue: 1,
                                        allowBlank: false,
                                        regex: /[0-9.]/
                                    }
                                },
                                {
                                    header: 'QTE',
                                    dataIndex: 'int_NUMBER',
                                    flex: 0.5,
                                    renderer: function (value) {
                                        return '<span style="color:green; font-weight:bold; font-size:1em;">' + amountformat(value) + '</span>';
                                    },
                                    align: 'right',
                                    editor: {
                                        minValue: 1,
                                        xtype: 'numberfield',
                                        allowBlank: false,
                                        selectOnFocus: true,
                                        maskRe: /[0-9.]/
                                    }
                                },

                                {
                                    text: 'MONTANT',
                                    flex: 1,
                                    align: 'right',
                                    renderer: amountformat,
                                    sortable: true,
                                    dataIndex: 'int_PRICE'
                                }, {
                                    header: 'LOTS',
                                    dataIndex: 'lotNums',
                                    flex: 1.1
                                },
                                {
                                    header: 'DATE DE PEREMPTION',

                                    dataIndex: 'datePeremption',
                                    flex: 1.1
                                },

                                {
                                    xtype: 'actioncolumn',
                                    width: 30,
                                    sortable: false,
                                    menuDisabled: true,
                                    items: [{
                                            icon: 'resources/images/duplicate_3671686.png',
                                            tooltip: 'Voir lots',
                                            scope: this,
                                            handler: this.onVoirLots,
                                            getClass: function (value, metadata, record) {
                                                if (record.get('lots').length > 0) {
                                                    return '';
                                                } else {
                                                    return 'x-hide-display'; //cache l'icone
                                                }
                                            }
                                        }]
                                },
                                {
                                    xtype: 'actioncolumn',
                                    width: 30,
                                    sortable: false,
                                    menuDisabled: true,
                                    /* retours du 10/10 : meme icone, fenetre de prevision du produit (detail habituel sans le droit) */
                                    items: [{
                                            icon: 'resources/images/icons/fam/application_view_list.png',
                                            tooltip: 'Prévision du produit : ventes, calcul de la quantité à commander',
                                            scope: this,
                                            handler: this.onPrevisionClick
                                        }]
                                },
                                {
                                    xtype: 'actioncolumn',
                                    width: 30,
                                    sortable: false,
                                    menuDisabled: true,
                                    items: [{
                                            icon: 'resources/images/icons/fam/grossiste.png',
                                            tooltip: 'Gerer le code article grossiste',
                                            scope: this,
                                            handler: this.onAddGrossisteClick,
                                            getClass: function (value, metadata, record) {
                                                if (record.get('str_CODE_ARTICLE') == "") {
                                                    return '';
                                                } else {
                                                    return 'x-hide-display'; //cache l'icone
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
                                            /* Un crayon sur une feuille ne disait pas « code-barres » :
                                             * pictogramme dedie (vente-theme.css). Il est dessine en
                                             * IMAGE DE FOND et non en « :before » : ExtJS pose la classe
                                             * sur une balise <img>, qui ne rend aucun pseudo-element. */
                                            iconCls: 'vp-icone-ean',
                                            tooltip: 'Ajouter ou modifier le code EAN de cet article',
                                            // Repris dans l'attribut alt de l'image : c'est ce que lit
                                            // une synthese vocale, l'info-bulle ne lui parvenant pas.
                                            altText: 'Ajouter ou modifier le code EAN',
                                            scope: this,
                                            handler: this.onMajCodeEanClick
                                        }]
                                },
                                {
                                    xtype: 'actioncolumn',
                                    width: 30,
                                    sortable: false,
                                    menuDisabled: true,
                                    items: [{
                                            icon: 'resources/images/icons/fam/delete.png',
                                            tooltip: 'Supprimer',
                                            scope: this,
                                            handler: this.onRemoveClick
                                        }]
                                }
                            ],
                            tbar: [{
                                    xtype: 'textfield',
                                    id: 'rechercherDetail',
                                    name: 'rechercherDetail',
                                    emptyText: 'Recherche',
                                    flex: 1,
                                    listeners: {
                                        'render': function (cmp) {
                                            cmp.getEl().on('keypress', function (e) {
                                                if (e.getKey() === e.ENTER) {
                                                    ecranCommande().onRechClick();
                                                }
                                            });
                                        }
                                    }
                                },
                                '-', {
                                    xtype: 'combobox',
                                    name: 'str_TYPE_TRANSACTION',
                                    margins: '0 0 0 10',
                                    id: 'str_TYPE_TRANSACTION',
                                    store: store_type,
                                    valueField: 'str_TYPE_TRANSACTION',
                                    displayField: 'str_desc',
                                    typeAhead: true,
                                    queryMode: 'local',
                                    emptyText: 'Filtre article...',
                                    value: 'ALL',
                                    flex: 1,
                                    listeners: {
                                        select: function (cmp) {
                                            const value = cmp.getValue();
                                            str_TYPE_TRANSACTION = value;


                                            ecranCommande().onRechClick();
                                        }
                                    }
                                },
                                testextjs.view.commandemanagement.disponibilite.DisponibilitePharmaMl.comboFiltre('filtreDispo', function (v) {
                                    testextjs.view.commandemanagement.disponibilite.DisponibilitePharmaMl.filtrer(Ext.getCmp('gridpanelID').getStore(), ecranCommande().etatDispo || {}, v);
                                })


                            ],
                            bbar: {
                                xtype: 'pagingtoolbar',
                                pageSize: itemsPerPageGrid,
                                store: store_details_order,
                                displayInfo: true,
                                plugins: new Ext.ux.ProgressBarPager(),
                                listeners: {
                                    beforechange: function (page, currentPage) {

                                        const myProxy = this.store.getProxy();
                                        const val = Ext.getCmp('rechercherDetail');
                                        const filtre = Ext.getCmp('str_TYPE_TRANSACTION');

                                        myProxy.params = {
                                            query: '',
                                            filtre: 'ALL',
                                            orderId: ecranCommande().getNameintern()

                                        };
                                        myProxy.setExtraParam('query', val.getValue());
                                        myProxy.setExtraParam('filtre', filtre.getValue());
                                        myProxy.setExtraParam('orderId', ecranCommande().getNameintern());
                                    }

                                }

                            },
                            listeners: {
                                scope: this

                            }
                        }

                    ]

                },
                {
                    xtype: 'toolbar',
                    ui: 'footer',
                    dock: 'bottom',
                    border: '0',
                    items: [
                        /* Export CSV de la commande en cours : meme fichier (CIP;QTE) que les
                         * autres exports, telecharge directement au clic. */
                        /* plan du 21/11, point 16 : boutons du bas au nouveau style (taille normale : la barre tient sur une ligne en 1280 px,
                           « Commander par PharmaML » compris en 1366 px), chacun avec l'icone de son action */
                        {
                            text: '\u2B07 Exporter CSV',
                            id: 'btn_export_cmd_csv',
                            cls: 'ordo-btn',
                            tooltip: 'Exporter les lignes de cette commande au format CSV',
                            scope: this,
                            handler: this.onExportCsvCommande
                        },
                        /* Import de la reponse du grossiste : fichier CSV ou Excel, une ligne par
                         * produit. L'import n'ecrit rien tout seul - il rend un compte rendu que
                         * l'officine lit avant de decider, les substitutions etant signalees. */
                        {
                            text: '\u2B06 Réponse du grossiste',
                            id: 'btn_import_reponse',
                            cls: 'ordo-btn',
                            tooltip: 'Charger le fichier de réponse (CSV ou Excel) envoyé par le grossiste',
                            scope: this,
                            handler: this.onImporterReponseGrossiste
                        },
                        {text: '\u2714 Vérifier la disponibilité', id: 'btn_cmd_dispo_verifier', cls: 'ordo-btn',
                            tooltip: 'Vérifie TOUS les produits de la commande auprès du grossiste, par PharmaML (information seulement, aucune commande).'
                                    + '<br/>Le \u27F3 de la colonne Dispo vérifie un seul produit.',
                            handler: function (b) {
                                /* plan du 21/11, point 4.5 : bouton grise quand la disponibilite est coupee */
                                if (b && b.dispoCoupee) {
                                    return;
                                }
                                ecranCommande().verifierDispo(false);
                            }},
                        {text: '\u27F3 Revérifier les indisponibles', id: 'btn_cmd_dispo_reverifier', cls: 'ordo-btn',
                            tooltip: 'Interroger un grossiste au choix pour les produits non disponibles',
                            handler: function () {
                                ecranCommande().verifierDispo(true);
                            }},
                        {text: '\uD83D\uDDA8 Imprimer la disponibilité', id: 'btn_cmd_dispo_imprimer', cls: 'ordo-btn',
                            tooltip: 'Imprimer le résultat de la dernière vérification de disponibilité',
                            handler: function () {
                                var e = ecranCommande();
                                testextjs.view.commandemanagement.disponibilite.DisponibilitePharmaMl.imprimer('COMMANDE', e.getNameintern(), e.getOdatasource() && e.getOdatasource().str_REF_ORDER);
                            }},
                        '->',
                        /* retours du 08/10 (8) puis du 09/10 (2) : passer la commande par PharmaML, en bas a cote des
                         * autres boutons ; visible seulement si le grossiste a un lien PharmaML (etatBoutonPharmaMl) */
                        {
                            text: '\uD83D\uDCE8 Commander par PharmaML',
                            id: 'btn_cmd_envoyer_pml',
                            cls: 'ordo-btn btn-commander-pml',
                            hidden: true,
                            handler: function () {
                                ecranCommande().envoyerPharmaMl();
                            }
                        },
                        {
                            text: '\uD83D\uDCE6 Créer bon de livraison',
                            id: 'btn_creerbl',
                            cls: 'ordo-btn-primaire',
                            tooltip: 'Créer le bon de livraison de cette commande',
                            scope: this,
                            handler: this.onCreateBLClick
                        },

                        {
                            text: '\u21A9 Retour',
                            id: 'btn_cancel',
                            cls: 'ordo-btn',
                            tooltip: 'Revenir à la liste des commandes',
                            scope: this,
                            hidden: false,
                            handler: this.onbtncancel
                        }
                    ]
                }
            ]
        });
        this.callParent();
        this.etatDispo = {};
        if (this.estModification()) {
            this.chargerDispo();
        }
        this.on('afterlayout', this.loadStore, this, {
            delay: 1,
            single: true
        });
        if (str_STATUT === "is_Waiting") {
            Ext.getCmp('btn_save').show();
        }

        if (this.estModification()) {
            this.poserRepartiteurDeLaCommande(this.getOdatasource());
            int_montant_achat = Ext.util.Format.number(this.getOdatasource().PRIX_ACHAT_TOTAL, '0,000.');
            int_montant_vente = Ext.util.Format.number(this.getOdatasource().PRIX_VENTE_TOTAL, '0,000.');
            Ext.getCmp('int_VENTE').setValue(int_montant_vente + '  CFA');
            Ext.getCmp('int_ACHAT').setValue(int_montant_achat + '  CFA');
            str_STATUT = this.getOdatasource().str_STATUT;

        }


        if (this.estModification()) {
            this.chargerSubstitutions();
            this.etatBoutonPharmaMl(this.getOdatasource());
            /* retour du 22/11 : previsions des produits de la commande calculees a l'ouverture */
            testextjs.view.commandemanagement.analyse.FenetrePrevision.actualiser('COMMANDE', this.getNameintern());
        }
        /* plan du 21/11, point 16.1 : lot et peremption en commande en cours, si le parametre est a 1 */
        var ecranLots = this;
        testextjs.view.commandemanagement.order.action.LotsCommande.lireParametre(function (actif) {
            ecranLots.saisieLots = actif;
        });
        Ext.getCmp('gridpanelID').on('celldblclick', function (view, td, ci, record) {
            var col = view.getGridColumns()[ci];
            if (ecranLots.saisieLots && col && (col.dataIndex === 'lotNums' || col.dataIndex === 'datePeremption')) {
                testextjs.view.commandemanagement.order.action.LotsCommande.ouvrirLots(record.get('lg_ORDERDETAIL_ID'), function () {
                    ecranLots.onRechClick();
                });
                return false;
            }
        });
        Ext.getCmp('gridpanelID').on('cellclick', function (view, td, ci, record, tr, ri, e) {
            var retrait = e && e.getTarget && e.getTarget('[data-retirer-substitution]');
            if (retrait) {
                e.preventDefault();
                ecranCommande().retirerSubstitution(retrait.getAttribute('data-retirer-substitution'), record.get('lg_FAMILLE_NAME'));
                return false;
            }
            var tva = e && e.getTarget && e.getTarget('[data-corriger-tva]');
            if (tva) {
                ecranCommande().choisirTva(tva, record);
                return false;
            }
            if (e && e.getTarget && e.getTarget('[data-verif-dispo]')) {
                ecranCommande().verifierDispoProduit(record.get('lg_FAMILLE_ID'));
                return false;
            }
        });
        Ext.getCmp('gridpanelID').getStore().on('beforeload', this.oublierConfirmationTva, this);
        Ext.getCmp('gridpanelID').getView().on('refresh', this.oublierConfirmationTva, this);
        this.on('destroy', this.oublierConfirmationTva, this);
        Ext.getCmp('gridpanelID').on('edit', function (editor, e) {
            let qte = Number(e.record.data.int_NUMBER);
            let url = '../api/v1/commande/updateorderitem';
            testextjs.app.getController('App').ShowWaitingProcess();
            if (e.field === 'lg_FAMILLE_PRIX_VENTE') {
                url = '../api/v1/commande/orderitem-prix-vente';
            }
            Ext.Ajax.request({
                url: url,
                method: 'POST',
                headers: {'Content-Type': 'application/json'},
                params: Ext.JSON.encode({
                    id: e.record.data.lg_ORDERDETAIL_ID,
                    grossisteId: Ext.getCmp('lgGROSSISTEID').getValue(),
                    prixAchat: e.record.data.int_PAF,
                    prixVente: e.record.data.lg_FAMILLE_PRIX_VENTE,
                    stock: qte
                }),
                success: function (response) {
                    testextjs.app.getController('App').StopWaitingProcess();
                    const object = Ext.JSON.decode(response.responseText, true);
                    if (!object.success) {
                        Ext.MessageBox.alert('Error Message', "L'opération a échoué");
                        Ext.getCmp('gridpanelID').getStore().reload();
                        return;
                    }

                    e.record.commit();
                    Ext.getCmp('gridpanelID').getStore().reload();

                    Ext.getCmp('str_NAME').focus(true, 100, function () {
                        Ext.getCmp('str_NAME').setValue("");
                        Ext.getCmp('str_NAME').selectText(0, 1);
                    });

                    ecranCommande().getCommandeAmount(ecranCommande().getNameintern());
                },
                failure: function (response) {
                    testextjs.app.getController('App').StopWaitingProcess();
                    console.log("Bug " + response.responseText);
                    Ext.MessageBox.alert('Error Message', response.responseText);
                }
            });
        });
    },
    /*
     * L'ecran sert a DEUX choses : creer une commande, ou modifier une commande existante. Le mode
     * se lisait jusqu'ici en comparant le titre de la fenetre a la chaine « Modifier les informations
     * de la commande » - et ce titre etait range dans une globale partagee par une quinzaine
     * d'ecrans. Ouvrir un autre ecran entre-temps suffisait donc a fausser le test : on choisissait
     * la mauvaise branche sans le moindre message.
     *
     * On se fonde desormais sur ce qui distingue vraiment les deux ouvertures. OrderManager passe
     * l'identifiant de la commande en modification (« onManageDetailsClick ») et la chaine « 0 » en
     * creation (« onAddClick ») ; c'est deja ce que lit le debut de initComponent. Renommer le menu
     * ou traduire le titre ne casse plus rien.
     *
     * A noter : la configuration « mode » n'est pas utilisable ici. Le chargeur generique
     * onLoadNewComponentWithDataSource ne transmet que nameintern, titre et odatasource - « mode »
     * resterait vide et l'ecran croirait etre en creation.
     */
    /*
     * Demande du 27/12 : corriger la TVA d'un produit depuis sa ligne. Clic sur le taux : les autres taux ; choix :
     * confirmation posee sur la cellule. La fiche du produit est corrigee, avec sa trace dans l'historique.
     */
    /* la confirmation ne survit ni au rechargement de la liste ni a la fermeture de l'ecran */
    oublierConfirmationTva: function () {
        if (this.menuTva) {
            this.menuTva.destroy();
            this.menuTva = null;
        }
        if (this.retirerConfirmationTva) {
            this.retirerConfirmationTva();
            this.retirerConfirmationTva = null;
        }
    },

    choisirTva: function (cible, record) {
        var me = this, avant = record.get('int_TVA'), fichier = record.get('tvaFichier');
        /* taux du fichier affiche : celui de la fiche devient un choix, pour le garder */
        var affiche = fichier === null || fichier === undefined ? avant : fichier;
        me.oublierConfirmationTva();
        /* deux clics rapproches : seule la reponse du dernier ouvre son menu */
        var demande = me.demandeTva = (me.demandeTva || 0) + 1;
        Ext.Ajax.request({
            method: 'GET', url: '../api/v1/common/tvas',
            callback: function (opts, ok, rep) {
                if (demande !== me.demandeTva) {
                    return;
                }
                var o = Ext.decode(ok && rep.responseText || '', true) || {}, choix = [];
                Ext.each(o.results || o.data || [], function (t) {
                    if (Number(t.int_VALUE) !== affiche) {
                        choix.push({text: t.int_VALUE + ' %', itemId: 'tva' + t.int_VALUE, handler: function () {
                                Ext.defer(function () {
                                    /* liste rechargee entre-temps : le taux clique n'est plus a l'ecran */
                                    if (me.isDestroyed || !document.body.contains(cible)) {
                                        return;
                                    }
                                    me.retirerConfirmationTva = PrestigeConfirmation.icone(cible, 'Mettre ' + t.int_VALUE + ' % ?', function () {
                                        me.corrigerTva(record, t, avant);
                                    });
                                }, 1);
                            }});
                    }
                });
                if (me.isDestroyed) {
                    return;
                }
                if (!choix.length) {
                    PrestigeToast.afficher('Les taux de TVA n\'ont pas pu être lus. Réessayez.', {niveau: 'erreur'});
                    return;
                }
                if (document.body.contains(cible)) {
                    me.menuTva = Ext.create('Ext.menu.Menu', {itemId: 'menuTva', plain: true, minWidth: 70, items: choix});
                    me.menuTva.showBy(cible, 'tr-br?');
                }
            }
        });
    },

    corrigerTva: function (record, taux, avant) {
        var me = this, id = record.get('lg_FAMILLE_ID');
        Ext.Ajax.request({
            method: 'POST', url: '../api/v1/fichearticle/' + encodeURIComponent(id) + '/tva', timeout: 60000,
            jsonData: {codeTvaId: taux.lg_CODE_TVA_ID, affiche: avant, commande: me.getNameintern()},
            callback: function (opts, ok, rep) {
                var o = Ext.decode(rep && rep.responseText || '', true) || {}, grille = me.isDestroyed ? null : me.down('#gridpanelID');
                if (o.success === true) {
                    PrestigeToast.afficher(record.get('lg_FAMILLE_NAME') + ' : ' + (avant === null ? 'aucun taux' : avant + ' %') + ' → ' + o.tva + ' %',
                            {niveau: 'ok', titre: 'TVA corrigée sur la fiche'});
                } else {
                    PrestigeToast.afficher(o.msg || 'Le serveur n\'a pas répondu. La TVA n\'est peut-être pas corrigée.', {niveau: 'erreur', titre: 'TVA du produit'});
                }
                if (!grille || grille.isDestroyed) {
                    return;
                }
                if (o.success === true) {
                    grille.getStore().each(function (r) {
                        if (r.get('lg_FAMILLE_ID') === id) {
                            r.set('int_TVA', o.tva);
                            r.set('tvaFichier', null);
                            r.commit();
                        }
                    });
                } else {
                    grille.getStore().reload();
                }
                /* la douchette reste prete */
                Ext.getCmp('str_NAME').focus(true, 100);
            }
        });
    },

    /* Plan d'octobre 1.2 : disponibilite PharmaML (information seulement). */
    verifierDispo: function (indisponibles) {
        var me = this;
        if (!me.estModification()) {
            Ext.MessageBox.alert('Disponibilité', 'Enregistrez d\'abord la commande.');
            return;
        }
        testextjs.view.commandemanagement.disponibilite.DisponibilitePharmaMl.verifier({
            source: 'COMMANDE', id: me.getNameintern(), indisponibles: indisponibles,
            apres: function (etat) {
                me.etatDispo = etat;
                Ext.getCmp('gridpanelID').getView().refresh();
            }
        });
    },

    /* retours du 08/10 : verification d'un seul produit, depuis sa ligne */
    verifierDispoProduit: function (familleId) {
        var me = this;
        testextjs.view.commandemanagement.disponibilite.DisponibilitePharmaMl.verifierProduit({
            source: 'COMMANDE', id: me.getNameintern(),
            apres: function (etat) {
                me.etatDispo = etat;
                Ext.getCmp('gridpanelID').getView().refresh();
            }
        }, familleId);
    },

    chargerDispo: function () {
        var me = this;
        testextjs.view.commandemanagement.disponibilite.DisponibilitePharmaMl.chargerEtat('COMMANDE', me.getNameintern(), function (etat, active) {
            me.etatDispo = etat;
            me.dispoActive = active;
            testextjs.view.commandemanagement.disponibilite.DisponibilitePharmaMl.appliquerActive(active, ['btn_cmd_dispo_verifier']);
            var g = Ext.getCmp('gridpanelID');
            if (g && g.rendered) {
                g.getView().refresh();
            }
        });
    },

    estModification: function () {
        return this.getNameintern() !== "0";
    },

    /*
     * Repartiteur de la commande rappele a l'ouverture, en modification.
     *
     * L'ecran posait ici le LIBELLE du repartiteur dans une liste dont la valeur est un identifiant.
     * Tant que l'utilisateur ne rouvrait pas la liste, tout ce que l'ecran envoyait ensuite comme
     * « grossisteId » etait donc ce libelle : la creation d'un produit depuis la commande recevait un
     * libelle et ne pouvait pas preselectionner le repartiteur.
     *
     * On pose desormais l'identifiant, apres avoir mis la ligne correspondante dans le magasin - sans
     * elle la liste afficherait l'identifiant brut au lieu du libelle, le magasin n'etant charge qu'au
     * premier deroulement. A defaut d'identifiant on repose le libelle, exactement comme avant : une
     * base qui ne le renverrait pas se comporte comme aujourd'hui plutot que de perdre l'affichage.
     */
    poserRepartiteurDeLaCommande: function (source) {
        var combo = Ext.getCmp('lgGROSSISTEID');
        if (!combo || !source) {
            return;
        }
        var libelle = source.str_GROSSISTE_LIBELLE;
        var identifiant = source.lg_GROSSISTE_ID;
        if (!identifiant) {
            combo.setValue(libelle);
            return;
        }
        var magasin = combo.getStore();
        if (magasin && magasin.findExact('lg_GROSSISTE_ID', identifiant) === -1) {
            magasin.add({lg_GROSSISTE_ID: identifiant, str_LIBELLE: libelle || identifiant});
        }
        combo.setValue(identifiant);
    },

    loadStore: function () {
        ecranCommande().onRechClick();
    },

    /*
     * Retours du 08/10 (7) : substitutions PharmaML de cette commande. Lignes livrees a la place d'un autre produit
     * (badge « Remplace … », retrait possible avant reception) et equivalents proposes encore a decider (bandeau).
     */
    /*
     * Retours du 08/10 (8) : bouton « Commander par PharmaML » de l'ecran de la commande. Visible si le grossiste a un
     * lien PharmaML ; desactive (avec la raison) si l'envoi a deja ete recu ou repondu par le grossiste.
     */
    etatBoutonPharmaMl: function (d) {
        var b = Ext.getCmp('btn_cmd_envoyer_pml'), E = testextjs.view.commandemanagement.order.EnvoiPharmaMl;
        if (!b || !d) {
            return;
        }
        b.setVisible(!!d.str_GROSSISTE_URLPHARMAML);
        var clos = E.ENVOIS_CLOS[d.str_ENVOI_PHARMAML];
        b.setDisabled(!!clos);
        /* un bouton desactive n'a pas d'info-bulle : la raison est dans le libelle */
        b.setText(clos ? (d.str_ENVOI_PHARMAML === 'EN_ATTENTE' ? 'Déjà envoyée (en attente)' : 'Déjà envoyée (répondue)') : '📨 Commander par PharmaML');
        b.setTooltip(clos ? 'Commande ' + clos + ' (' + (d.dt_ENVOI_PHARMAML || '') + ') : pas de renvoi'
                : 'Envoyer cette commande au grossiste par PharmaML ; les produits non livrés vont dans la liste des ruptures');
    },

    envoyerPharmaMl: function () {
        var me = this, d = me.getOdatasource() || {}, g = Ext.getCmp('gridpanelID');
        testextjs.view.commandemanagement.order.EnvoiPharmaMl.envoyerCommande({
            commandeId: me.getNameintern(), reference: d.str_REF_ORDER, grossiste: d.str_GROSSISTE_LIBELLE,
            lignes: g ? g.getStore().getTotalCount() : undefined
        }, function (r) {
            if (r.success) {
                d.str_ENVOI_PHARMAML = r.enAttente ? 'EN_ATTENTE' : 'REPONDUE';
                d.dt_ENVOI_PHARMAML = Ext.Date.format(new Date(), 'd/m/Y H:i');
            } else if (r.enAttente || r.dejaRepondue) {
                d.str_ENVOI_PHARMAML = r.enAttente ? 'EN_ATTENTE' : 'REPONDUE';
            }
            me.etatBoutonPharmaMl(d);
            if (g) {
                g.getStore().reload();
            }
            me.getCommandeAmount(me.getNameintern());
            me.chargerSubstitutions();
        });
    },

    chargerSubstitutions: function () {
        var me = this;
        Ext.Ajax.request({
            method: 'GET', url: '../api/v1/pharma/substitutions/commande/' + encodeURIComponent(me.getNameintern()),
            success: function (r) {
                var o = Ext.decode(r.responseText, true) || {}, g = Ext.getCmp('gridpanelID'), bandeau;
                if (!o.success || !g || g.isDestroyed) {
                    return;
                }
                me.substitutions = {};
                Ext.each(o.data || [], function (s) {
                    if (s.ligneCommandeId && s.statut === 'AJOUTE') {
                        me.substitutions[s.ligneCommandeId] = s;
                    }
                });
                bandeau = g.down('#bandeauSubstitutions');
                if (bandeau) {
                    g.removeDocked(bandeau, true);
                }
                if (o.aDecider > 0) {
                    g.addDocked({xtype: 'component', dock: 'top', itemId: 'bandeauSubstitutions', cls: 'bandeau-substitutions',
                        style: 'padding:6px 10px;background:#fdf0d2;color:#8a5a00;font-weight:600',
                        html: o.aDecider + ' équivalent(s) proposé(s) par le grossiste à décider : '
                                + '<a href="#" data-ouvrir-propositions="1" style="color:#2E75B6">ouvrir la liste des ruptures</a>',
                        listeners: {
                            afterrender: function (c) {
                                c.getEl().on('click', function (ev) {
                                    if (ev.getTarget('[data-ouvrir-propositions]')) {
                                        ev.preventDefault();
                                        testextjs.view.commandemanagement.order.EnvoiPharmaMl.ouvrirPropositions(me.getOdatasource().str_REF_ORDER);
                                    }
                                });
                            }
                        }});
                }
                g.getView().refresh();
            }
        });
    },

    retirerSubstitution: function (id, nom) {
        var me = this;
        Ext.MessageBox.confirm('Retirer de la commande', 'Retirer « ' + Ext.String.htmlEncode(nom || '') + ' » de la commande ?'
                + '<br>Le grossiste l\'a livré à la place d\'un autre produit ; la ligne et son montant sont retirés.', function (b) {
            if (b !== 'yes') {
                return;
            }
            Ext.Ajax.request({
                method: 'POST', url: '../api/v1/pharma/substitutions/' + encodeURIComponent(id) + '/retirer',
                success: function (r) {
                    var o = Ext.decode(r.responseText, true) || {};
                    if (!o.success) {
                        Ext.MessageBox.alert('Retirer de la commande', Ext.String.htmlEncode(o.msg || 'Retrait impossible.'));
                        return;
                    }
                    Ext.getCmp('gridpanelID').getStore().reload();
                    me.getCommandeAmount(me.getNameintern());
                    me.chargerSubstitutions();
                }
            });
        });
    },

    onbtndetail: function () {

        new testextjs.view.configmanagement.famille.action.detailArticle({

            produitId: Ext.getCmp('lg_FAMILLE_ID_VENTE').getValue(),
            parentview: this,
            mode: "detail",
            titre: "Detail sur l'article [" + Ext.getCmp('str_NAME').getValue() + "]"
        });
    },
    onchangeGrossiste: function () {
        testextjs.app.getController('App').ShowWaitingProcess();

        Ext.Ajax.request({
            url: '../api/v1/commande/change-grossiste',
            method: 'GET',
            timeout: 2400000,
            params: {
                orderId: ecranCommande().getNameintern(),
                grossisteId: Ext.getCmp('lgGROSSISTEID').getValue()
            },
            success: function (response) {
                testextjs.app.getController('App').StopWaitingProcess();

                Ext.getCmp('str_NAME').focus(true, 100, function () {
                    Ext.getCmp('str_NAME').selectText(0, 1);
                });

            },
            failure: function (response) {

                console.log("Bug " + response.responseText);
                Ext.MessageBox.alert('Error Message', response.responseText);
                testextjs.app.getController('App').StopWaitingProcess();
            }
        });
    },
    /* Export CSV des lignes de la commande ouverte : meme format que les autres exports
     * (code produit ; quantite), telecharge directement au clic. */
    onExportCsvCommande: function () {
        if (!ref_final || ref_final === "0") {
            Ext.MessageBox.alert('Message', "Aucune commande ouverte : rien à exporter.");
            return;
        }
        window.location = '../api/v1/commande/export-csv?id=' + encodeURIComponent(ref_final);
    },

    /*
     * Import de la reponse du grossiste.
     *
     * Le fichier - CSV ou classeur Excel, sans ligne d'en-tete - porte une ligne par produit :
     * code envoye ; quantite commandee ; code reponse ; quantite recue ; prix d'achat ; designation
     * (la designation etant facultative).
     *
     * L'import n'ecrit RIEN : le serveur confronte le fichier aux lignes de la commande et rend un
     * compte rendu en trois tas, que cette fenetre affiche. Les lignes ou le grossiste a servi un
     * AUTRE produit ne sont jamais appliquees d'office : porter la quantite d'un produit sur la
     * ligne d'un autre fausserait l'entree en stock. L'officine tranche, dossier en main.
     */
    onImporterReponseGrossiste: function () {
        var me = this;
        if (!ref_final || ref_final === "0") {
            Ext.MessageBox.alert('Message', "Ouvrez d'abord une commande.");
            return;
        }
        var fenetre = Ext.create('Ext.window.Window', {
            title: 'Importer la réponse du grossiste',
            modal: true, width: 560, bodyPadding: 12, layout: 'anchor',
            items: [{
                    xtype: 'form', itemId: 'formImport', border: false,
                    items: [{
                            xtype: 'component',
                            html: '<div style="margin-bottom:10px;color:#333;">Fichier <b>CSV</b> ou'
                                    + ' <b>Excel</b>, une ligne par produit, sans ligne d\'en-tête :<br>'
                                    + '<code>code envoyé ; qté commandée ; code réponse ; qté reçue ;'
                                    + ' prix achat ; désignation</code><br>'
                                    + '<span style="color:#666;">La désignation est facultative.</span></div>'
                        }, {
                            xtype: 'filefield', name: 'fichier', itemId: 'fichier', anchor: '100%',
                            emptyText: 'Choisir le fichier de réponse...', buttonText: 'Parcourir',
                            allowBlank: false
                        }]
                }],
            buttons: [{
                    text: 'Analyser le fichier', itemId: 'btnAnalyser',
                    handler: function (bouton) {
                        var formulaire = fenetre.down('#formImport').getForm();
                        if (!formulaire.isValid()) {
                            return;
                        }
                        bouton.disable();
                        formulaire.submit({
                            url: '../api/v1/order-detail/reponse-grossiste/' + encodeURIComponent(ref_final),
                            waitMsg: 'Lecture du fichier . . .',
                            success: function (form, action) {
                                bouton.enable();
                                fenetre.close();
                                me.afficherCompteRenduReponse(action.result || {});
                            },
                            failure: function (form, action) {
                                bouton.enable();
                                /* ExtJS traite « success:false » comme un echec de formulaire : le
                                 * compte rendu est pourtant dans la reponse, on l'affiche au lieu
                                 * d'un message generique. */
                                var r = action.result || {};
                                if (r.reconnues || r.aArbitrer || r.rejetees) {
                                    fenetre.close();
                                    me.afficherCompteRenduReponse(r);
                                } else {
                                    Ext.MessageBox.alert('Message',
                                            r.message || "Le fichier n'a pas pu être lu.");
                                }
                            }
                        });
                    }
                }, {
                    text: 'Annuler', handler: function () { fenetre.close(); }
                }]
        });
        fenetre.show();
    },

    /*
     * Compte rendu de l'import : trois listes, chacune avec son motif. Rien n'a encore ete ecrit.
     *
     * Le bouton « Appliquer » ne porte QUE sur les lignes reconnues, celles ou le produit, le code et la
     * quantite concordent. Les lignes a arbitrer (substitution, quantite hors commande, produit non servi)
     * restent au jugement de l'officine : elles se traitent a la main dans la grille de la commande.
     */
    afficherCompteRenduReponse: function (resultat) {
        var me = this;
        var lignes = [];
        var ajouter = function (tableau, categorie) {
            Ext.each(tableau || [], function (l) {
                lignes.push(Ext.apply({categorie: categorie}, l));
            });
        };
        var reconnues = resultat.reconnues || [];
        ajouter(reconnues, 'Reconnue');
        ajouter(resultat.aArbitrer, 'À arbitrer');
        ajouter(resultat.rejetees, 'Rejetée');

        var couleur = function (v) {
            if (v === 'Reconnue') { return '<span style="color:#1e7b34;font-weight:bold;">' + v + '</span>'; }
            if (v === 'À arbitrer') { return '<span style="color:#b36b00;font-weight:bold;">' + v + '</span>'; }
            return '<span style="color:#c0392b;font-weight:bold;">' + v + '</span>';
        };
        Ext.create('Ext.window.Window', {
            title: 'Réponse du grossiste — ' + (resultat.commande || '') + ' : ' + (resultat.lues || 0)
                    + ' ligne(s) lue(s), ' + ((resultat.reconnues || []).length) + ' reconnue(s), '
                    + ((resultat.aArbitrer || []).length) + ' à arbitrer, '
                    + ((resultat.rejetees || []).length) + ' rejetée(s)',
            modal: true, width: 1050, height: 520, layout: 'fit',
            items: [{
                    xtype: 'grid',
                    store: new Ext.data.Store({
                        fields: ['categorie', 'ligne', 'cipEnvoye', 'cipReponse', 'produit', 'designation',
                            'qteCommandee', 'qteCommandeeSysteme', 'qteRecue', 'prixAchat', 'motif'],
                        data: lignes
                    }),
                    columns: [
                        {header: 'État', dataIndex: 'categorie', width: 90, renderer: couleur},
                        {header: 'Ligne', dataIndex: 'ligne', width: 55, align: 'center'},
                        {header: 'Code envoyé', dataIndex: 'cipEnvoye', width: 100},
                        {header: 'Code réponse', dataIndex: 'cipReponse', width: 100},
                        {header: 'Produit', dataIndex: 'produit', flex: 1},
                        {header: 'Qté cdée', dataIndex: 'qteCommandee', width: 75, align: 'center'},
                        {header: 'Qté reçue', dataIndex: 'qteRecue', width: 75, align: 'center'},
                        {header: 'Prix achat', dataIndex: 'prixAchat', width: 80, align: 'center'},
                        {header: 'Commande', dataIndex: 'qteCommandeeSysteme', width: 110, align: 'center',
                            renderer: function (v, meta, rec) {
                                /* Ce que l'application va faire de la ligne, en clair. */
                                if (rec.get('categorie') !== 'Reconnue') {
                                    return v === null || v === undefined ? '' : v;
                                }
                                if (v === rec.get('qteRecue')) {
                                    return v + ' <span style="color:#666;">(inchangé)</span>';
                                }
                                return v + ' → <b>' + rec.get('qteRecue') + '</b>';
                            }},
                        {header: 'Observation', dataIndex: 'motif', flex: 1}
                    ]
                }],
            dockedItems: [{
                    xtype: 'toolbar', dock: 'bottom', ui: 'footer',
                    items: [{xtype: 'component', html: '<span style="color:#666;">Rien n\'est écrit tant que'
                                + ' vous n\'avez pas appliqué. Seules les lignes reconnues sont appliquées ;'
                                + ' les lignes à arbitrer restent à traiter dans la commande.</span>'},
                        '->',
                        {
                            text: 'Appliquer les ' + reconnues.length + ' ligne(s) reconnue(s)',
                            disabled: reconnues.length === 0,
                            handler: function (bouton) {
                                me.appliquerReponseGrossiste(reconnues, bouton.up('window'));
                            }
                        },
                        {text: 'Fermer', handler: function (b) { b.up('window').close(); }}]
                }]
        }).show();
    },

    /* Report effectif des quantites servies sur les lignes reconnues, apres confirmation. */
    appliquerReponseGrossiste: function (reconnues, fenetre) {
        var me = this;
        var change = 0;
        Ext.each(reconnues, function (l) {
            if (l.qteRecue !== l.qteCommandeeSysteme) {
                change++;
            }
        });
        Ext.MessageBox.confirm('Confirmation',
                'Appliquer la réponse du grossiste sur ' + reconnues.length + ' ligne(s) ?<br>'
                + change + ' ligne(s) verront leur quantité changer.',
                function (choix) {
                    if (choix !== 'yes') {
                        return;
                    }
                    Ext.Ajax.request({
                        method: 'POST',
                        url: '../api/v1/order-detail/reponse-grossiste/'
                                + encodeURIComponent(ref_final) + '/appliquer',
                        headers: {'Content-Type': 'application/json'},
                        jsonData: Ext.encode(Ext.Array.map(reconnues, function (l) {
                            return {detailId: l.detailId, qteRecue: l.qteRecue};
                        })),
                        success: function (reponse) {
                            var r = Ext.decode(reponse.responseText);
                            Ext.MessageBox.alert('Message', r.message || '');
                            if (r.success) {
                                if (fenetre) {
                                    fenetre.close();
                                }
                                Ext.getCmp('gridpanelID').getStore().reload();
                                /* Les totaux d'achat et de vente de l'entete suivent les quantites. */
                                me.getCommandeAmount(ref_final);
                            }
                        },
                        failure: function () {
                            Ext.MessageBox.alert('Message',
                                    "La mise à jour des quantités n'a pas abouti.");
                        }
                    });
                });
    },

    onbtncancel: function () {

        testextjs.app.getController('App').onLoadNewComponentWithDataSource("i_order_manager", "", "", "");
    },

    updateCip: function (win, formulaire) {
        let me = this;
        if (formulaire.isValid()) {
            let progress = Ext.MessageBox.wait('Veuillez patienter . . .', 'En cours de traitement!');
            Ext.Ajax.request({
                method: 'POST',
                headers: {'Content-Type': 'application/json'},
                url: '../api/v1/commande/cip',
                params: Ext.JSON.encode(formulaire.getValues()),
                success: function (response, options) {
                    progress.hide();
                    let result = Ext.JSON.decode(response.responseText, true);
                    if (result.success) {
                        win.destroy();
                        me.loadStore();
                    } else {
                        Ext.MessageBox.show({
                            title: 'Message d\'erreur',
                            width: 320,
                            msg: result.msg,
                            buttons: Ext.MessageBox.OK,
                            icon: Ext.MessageBox.ERROR

                        });
                    }

                },
                failure: function (response, options) {
                    win.destroy();
                    progress.hide();
                    Ext.Msg.alert("Message", 'Erreur du système ' + response.status);
                }

            });
        }
    },
    onAddGrossisteClick: function (grid, rowIndex) {
        let me = this;
        let rec = grid.getStore().getAt(rowIndex);
        let fam = rec.get('lg_FAMILLE_NAME');
        let lg_FAMILLE_ID1 = rec.get('lg_FAMILLE_ID');
        let lg_GROSSISTE_LIBELLE = rec.get('lg_GROSSISTE_LIBELLE');
        let win = Ext.create("Ext.window.Window", {
            // « titre » n'est pas une configuration d'ExtJS : la fenetre s'ouvrait sans aucun titre.
            title: "Ajouter un code article  [" + fam + "]",
            modal: true,
            width: 500,
            height: 200,
            maximizable: false,
            defaults: {
                anchor: '100%'
            },
            items: [
                {
                    xtype: 'form',
                    region: 'center',
                    bodyPadding: 10,
                    fieldDefaults: {
                        labelAlign: 'right',
                        labelWidth: 160,
                        msgTarget: 'side',
                        anchor: '100%'
                    },
                    items: [
                        {
                            xtype: 'fieldset',
                            title: 'Information Grossiste',
                            defaultType: 'textfield',
                            defaults: {
                                anchor: '100%'
                            },
                            items: [
                                {
                                    xtype: 'combobox',
                                    fieldLabel: 'Grossiste',
                                    name: 'refParent',
                                    width: 400,
                                    store: storerepartiteur,
                                    valueField: 'lg_GROSSISTE_ID',
                                    displayField: 'str_LIBELLE',
                                    queryMode: 'remote',
                                    emptyText: 'Choisir un grossiste...',
                                    value: lg_GROSSISTE_LIBELLE
                                },
                                {
                                    name: 'description',
                                    fieldLabel: 'Code article',
                                    emptyText: 'Code article',
                                    flex: 1,
                                    allowBlank: false,
                                    enableKeyEvents: true,
                                    listeners: {
                                        afterrender: function (field) {
                                            field.focus(true, 50);
                                        },
                                        specialKey: function (field, e) {
                                            if (e.getKey() === e.ENTER) {
                                                let formulaire = field.up('form');
                                                if (formulaire.isValid()) {
                                                    me.updateCip(win, formulaire);
                                                }

                                            }
                                        }
                                    }
                                },
                                {
                                    name: 'ref',
                                    hidden: true,
                                    value: lg_FAMILLE_ID1,
                                    flex: 1,
                                    allowBlank: false
                                }
                            ]

                        }
                    ],
                    dockedItems: [
                        {
                            xtype: 'toolbar',
                            dock: 'bottom',
                            ui: 'footer',
                            layout: {
                                pack: 'end',
                                type: 'hbox'
                            },
                            items: [
                                {
                                    xtype: 'button',
                                    text: 'Ajouter le code',
                                    handler: function (btn) {
                                        let formulaire = btn.up("form");
                                        if (formulaire.isValid()) {
                                            me.updateCip(win, formulaire);

                                        } else {
                                            Ext.Msg.alert('Invalid Data', 'Veuillez saissir.');
                                        }
                                    }
                                },
                                {
                                    text: "Fermer",
                                    handler: function () {
                                        win.hide();
                                    }
                                }
                            ]
                        }

                    ]
                }
            ]

        });
        win.show();


    },
    /**
     * Mise a jour du code EAN de l'article de la ligne cliquee.
     *
     * Le code est ecrit sur le produit ET sur son deconditionne : les deux designent la meme boite et
     * doivent porter le meme code, sans quoi la douchette n'en retrouve qu'un. Le serveur s'en charge,
     * quel que soit celui des deux sur lequel on a clique, et refuse un code deja porte par un autre
     * article en nommant le porteur.
     */
    onMajCodeEanClick: function (grid, rowIndex) {
        let rec = grid.getStore().getAt(rowIndex);
        let familleId = rec.get('lg_FAMILLE_ID');
        let designation = rec.get('lg_FAMILLE_NAME');

        let envoyer = function (win, champ) {
            let code = Ext.String.trim(champ.getValue() || '');
            if (!code) {
                Ext.Msg.alert('Code EAN', 'Saisissez le code avant de valider.');
                return;
            }
            Ext.Ajax.request({
                method: 'PUT',
                // Le code voyage dans l'adresse et non dans le corps : le service n'accepte que du
                // JSON, et un corps de formulaire lui vaudrait un refus « 415 ».
                url: '../api/v1/fichearticle/code-ean/' + familleId + '?ean=' + encodeURIComponent(code),
                success: function (response) {
                    let reponse = Ext.JSON.decode(response.responseText, true) || {};
                    if (reponse.success) {
                        /* plan du 15/12, point 3 : plus de message de reussite (« Code EAN mis a jour ») */
                        win.close();
                    } else {
                        /* Le code appartient a un autre article : on garde la fenetre ouverte et on
                         * represente la saisie, ENTIEREMENT SELECTIONNEE. Le focus seul obligeait a
                         * effacer le code a la main avant d'en scanner un autre ; selectionne, il est
                         * remplace d'un coup par la douchette ou par la frappe.
                         * La selection est posee APRES la fermeture du message : tant qu'il est
                         * affiche, il retient le focus et la selection serait perdue. */
                        Ext.Msg.alert('Code EAN', reponse.message || 'La mise a jour a echoue.',
                                function () {
                                    champ.focus(true, 50);
                                    Ext.defer(function () {
                                        champ.selectText();
                                    }, 80);
                                });
                    }
                },
                failure: function (response) {
                    Ext.Msg.alert('Code EAN', 'Le serveur n\'a pas repondu : ' + response.status);
                }
            });
        };

        let win = Ext.create('Ext.window.Window', {
            title: 'Code EAN — ' + designation,
            modal: true,
            width: 520,
            maximizable: false,
            items: [{
                    xtype: 'form',
                    bodyPadding: 10,
                    fieldDefaults: {labelAlign: 'right', labelWidth: 160, msgTarget: 'side', anchor: '100%'},
                    items: [{
                            xtype: 'fieldset',
                            title: 'Nouveau code EAN',
                            defaultType: 'textfield',
                            defaults: {anchor: '100%'},
                            items: [{
                                    name: 'codeEan',
                                    itemId: 'codeEan',
                                    fieldLabel: 'Code EAN',
                                    emptyText: 'Scannez ou saisissez le code',
                                    allowBlank: false,
                                    enableKeyEvents: true,
                                    listeners: {
                                        /* On presente le code actuel s'il en existe un, entierement
                                         * selectionne : la douchette ou la frappe le remplacent d'un
                                         * coup, et Entree seule le revalide - ce qui remet d'accord
                                         * un produit et son detail qui auraient diverge. */
                                        afterrender: function (champ) {
                                            champ.focus(true, 50);
                                            Ext.Ajax.request({
                                                method: 'GET',
                                                url: '../api/v1/fichearticle/code-ean/' + familleId,
                                                success: function (response) {
                                                    let lu = Ext.JSON.decode(response.responseText, true) || {};
                                                    if (!lu.success || !lu.codeEan) {
                                                        /* Aucun code sur l'article : le champ reste vide, mais
                                                         * le curseur doit s'y trouver quand meme - on scanne
                                                         * juste apres avoir clique l'icone. Le focus pose au
                                                         * rendu peut avoir ete perdu entre-temps, cette reponse
                                                         * arrivant apres l'ouverture de la fenetre. */
                                                        champ.focus(true, 50);
                                                        return;
                                                    }
                                                    champ.setValue(lu.codeEan);
                                                    champ.focus(true, 50);
                                                    Ext.defer(function () {
                                                        /* plan du 15/12, point 3 : saisie deja validee (scan rapide),
                                                         * la fenetre est fermee et le champ detruit */
                                                        if (!champ.isDestroyed && champ.inputEl) {
                                                            champ.selectText();
                                                        }
                                                    }, 80);
                                                },
                                                failure: function () {
                                                    // Le code n'a pas pu etre relu : le champ reste
                                                    // saisissable, curseur dedans.
                                                    champ.focus(true, 50);
                                                }
                                            });
                                        },
                                        specialkey: function (champ, e) {
                                            if (e.getKey() === e.ENTER) {
                                                envoyer(win, champ);
                                            }
                                        }
                                    }
                                }]
                        }],
                    dockedItems: [{
                            xtype: 'toolbar',
                            dock: 'bottom',
                            ui: 'footer',
                            layout: {pack: 'end', type: 'hbox'},
                            // Chaque action porte son pictogramme et son info-bulle : deux boutons
                            // de texte seul se ressemblent trop pour etre distingues d'un coup d'oeil,
                            // et l'un des deux enregistre pendant que l'autre abandonne.
                            items: [{
                                    xtype: 'button',
                                    text: 'Valider',
                                    itemId: 'btnValiderEan',
                                    icon: 'resources/images/icons/fam/accept.png',
                                    tooltip: 'Enregistrer ce code EAN sur l\'article et son détail',
                                    handler: function (btn) {
                                        envoyer(win, btn.up('form').down('#codeEan'));
                                    }
                                }, {
                                    text: 'Fermer',
                                    itemId: 'btnFermerEan',
                                    icon: 'resources/images/icons/fam/cross.gif',
                                    tooltip: 'Fermer sans rien enregistrer',
                                    handler: function () {
                                        win.close();
                                    }
                                }]
                        }]
                }]
        });
        win.show();
    },

    onbtnaddArticle: function () {
        var grossisteIdValue = Ext.getCmp('lgGROSSISTEID').getValue();
        new testextjs.view.configmanagement.famille.action.add2({
            odatasource: "",
            parentview: this,
            mode: "create",
            titre: "Creer un nouveau produit",
            type: "commande",
            grossisteId: grossisteIdValue
        });
    },
    onRemoveClick: function (grid, rowIndex) {
        let message = "Confirmer la suppresssion";
        PrestigeConfirmation.ligne('Message', message, function () {
                        const rec = grid.getStore().getAt(rowIndex);
                        testextjs.app.getController('App').ShowWaitingProcess();
                        Ext.Ajax.request({
                            method: 'DELETE',
                            url: '../api/v1/commande/item/' + rec.get('lg_ORDERDETAIL_ID'),
                            success: function (response) {
                                testextjs.app.getController('App').StopWaitingProcess();
                                grid.getStore().reload();
                                Ext.getCmp('str_NAME').focus(true, 100, function () {
                                    Ext.getCmp('str_NAME').selectText(0, 1);
                                });
                                ecranCommande().getCommandeAmount(ecranCommande().getNameintern());

                            },
                            failure: function (response) {
                                testextjs.app.getController('App').StopWaitingProcess();
                                /* plan du 15/12, point 3 : le pourquoi, lisible */
                                Ext.MessageBox.alert('Produit non retiré', PrestigeErreur.texte(response, 'Le produit n\'a pas pu être retiré'));
                                grid.getStore().reload();
                                /* contre-verification de Codex : montants recalcules aussi apres un refus */
                                ecranCommande().getCommandeAmount(ecranCommande().getNameintern());
                            }
                        });


                    });
    },

    /** Retours du 10/10 : fenetre de prevision du produit ; sans acces aux previsions, le detail habituel. */
    onPrevisionClick: function (grid, rowIndex) {
        var me = this, rec = grid.getStore().getAt(rowIndex);
        testextjs.view.commandemanagement.analyse.FenetrePrevision.ouvrir(rec.get('lg_FAMILLE_ID'), {
            cible: grid,
            siRefus: function () {
                me.onDetailClick(grid, rowIndex);
            }
        });
    },

    onDetailClick: function (grid, rowIndex) {
        const rec = grid.getStore().getAt(rowIndex);
        new testextjs.view.configmanagement.famille.action.detailArticle({
            odatasource: rec.data,
            produitId: rec.get('lg_FAMILLE_ID'),
            parentview: this,
            mode: "detail",
            titre: "Detail sur l'article [" + rec.get('str_DESCRIPTION') + "]"
        });
    },
    onVoirLots: function (grid, rowIndex) {

        const rec = grid.getStore().getAt(rowIndex);

        const achatsStore = Ext.create('Ext.data.Store', {
            fields: [
                {name: 'numeroLot', type: 'string'},
                {name: 'datePeremption', type: 'string'},
                {name: 'quantity', type: 'int'}
            ],
            data: rec.get('lots')


        });


        const form = Ext.create('Ext.window.Window',
                {
                    xtype: 'detailLot',
                    alias: 'widget.detailLot',
                    autoShow: true,
                    height: 400,
                    width: '50%',
                    modal: true,
                    title: '<span style="font-size:14px;"> DETAILS LOTS ' + rec.get('lg_FAMILLE_NAME') + '</span>',

                    closeAction: 'hide',

                    closable: true,
                    maximizable: true,
                    layout: {
                        type: 'fit'

                    },
                    dockedItems: [

                        {
                            xtype: 'toolbar',
                            dock: 'bottom',
                            ui: 'footer',
                            layout: {
                                pack: 'end',
                                type: 'hbox'
                            },
                            items: [

                                {
                                    xtype: 'button',
                                    itemId: 'btnCancel',
                                    text: 'Fermer',
                                    handler: function () {
                                        form.destroy();
                                    }

                                }
                            ]
                        }
                    ],
                    items: [
                        {
                            xtype: 'gridpanel',
                            store: achatsStore,
                            viewConfig: {
                                forceFit: true,
                                columnLines: true,
                                enableColumnHide: false

                            },

                            columns: [
                                {
                                    xtype: 'rownumberer',
                                    width: 50
                                },

                                {
                                    header: 'Numéro de lot',
                                    dataIndex: 'numeroLot',
                                    flex: 1,
                                    sortable: false,
                                    menuDisabled: true
                                }, {
                                    header: 'Quantité',
                                    xtype: 'numbercolumn',
                                    dataIndex: 'quantity',
                                    align: 'right',
                                    sortable: false,
                                    menuDisabled: true,
                                    flex: 1,
                                    format: '0,000.'

                                }, {
                                    header: 'Date de péremption',
                                    dataIndex: 'datePeremption',
                                    sortable: false,
                                    menuDisabled: true,
                                    flex: 1
                                }
                            ]


                        }
                    ]
                });

    },
    onRechClick: function () {
        const me = this;
        const val = Ext.getCmp('rechercherDetail');
        const filtre = Ext.getCmp('str_TYPE_TRANSACTION');
        Ext.getCmp('gridpanelID').getStore().load({
            params: {
                query: val.getValue(),
                filtre: filtre.getValue(),
                orderId: me.getNameintern()
            }
        });
    },

    /* retour du 06/12 : apres l'ajout d'un produit, la liste est relue sans voile « Chargement » (effet de la vente,
       hors « actuel ») et la ligne ajoutee clignote */
    rechargerApresAjout: function (familleId) {
        const me = this;
        const grille = Ext.getCmp('gridpanelID');
        const fin = PrestigeAjoutDiscret.sansVoile(grille);
        grille.getStore().load({
            params: {
                query: Ext.getCmp('rechercherDetail').getValue(),
                filtre: Ext.getCmp('str_TYPE_TRANSACTION').getValue(),
                orderId: me.getNameintern()
            },
            callback: function () {
                fin();
                PrestigeAjoutDiscret.clignoter(grille, 'lg_FAMILLE_ID', familleId);
            }
        });
    },

    getCommandeAmount: function (id) {
        const me = this;
        Ext.Ajax.request({
            method: 'GET',
            headers: {'Content-Type': 'application/json'},
            url: '../api/v1/commande/amount/' + id,
            success: function (response, options) {
                const data = Ext.JSON.decode(response.responseText, true);

                me.updateAmountFields(data);

            }
        });

    },
    updateAmountFields: function (data) {
        const me = this;
        if (data) {
            int_montant_achat = Ext.util.Format.number(data.prixAchat, '0,000.');
            int_montant_vente = Ext.util.Format.number(data.prixVente, '0,000.');
            Ext.getCmp('int_VENTE').setValue(int_montant_vente + '  CFA');
            Ext.getCmp('int_ACHAT').setValue(int_montant_achat + '  CFA');
            me.orderRef = data.orderRef;
            me.prixAchat = data.prixAchat;


        }

    },
    onPdfClick: function () {
        const me = this;
        const linkUrl = '../EditionCommandeServlet?orderId=' + me.getNameintern() + '&refCommande=' + me.getOdatasource().str_REF_ORDER;
        window.open(linkUrl);
    },
    /* ------------------------------------------------------------ scan d'etiquette grossiste (retours du 11/10) */

    /** Etiquette DataMatrix+ / QR+ d'Etiquettage Pro, ou debut d'un code GS1 (« 01 » + 14 chiffres). */
    ressembleEtiquette: function (brut) {
        const v = String(brut || '').trim().replace(/^\](d2|Q3|Q1|C1|e0)/, '');
        return /^EP1/i.test(v) || /91EPLUS1/.test(v) || /^\(01\)\d{14}/.test(v) || /^01\d{14}/.test(v) || /\u001d/.test(v);
    },

    etatScan: function (html, couleur) {
        Ext.getCmp('scanEtat').update(html ? '<span style="color:' + (couleur || '#1e8449') + ';font-weight:600">' + html + '</span>' : '');
        Ext.getCmp('scanEtatLigne').setVisible(!!html);
    },

    viderSaisieScan: function () {
        const c = Ext.getCmp('str_NAME');
        this.scanEnAttente = null;
        Ext.getCmp('int_QUANTITE').setValue(1);
        c.clearValue();
        c.setRawValue('');
        c.focus(true, 50);
    },

    /** Scan valide (Entree) : 1 boite par scan, ou identification puis quantite. */
    scannerEtiquette: function (saisie) {
        const me = this, mode = Ext.getCmp('scanMode').getValue().scanMode, maintenant = Date.now();
        /* Entree peut arriver par deux chemins (champ et liste) : un meme scan n'est traite qu'une fois */
        if (me.dernierScan && me.dernierScan.saisie === saisie && maintenant - me.dernierScan.t < 800) {
            return;
        }
        me.dernierScan = {saisie: saisie, t: maintenant};
        if (mode === 'QUANTITE') {
            me.appelScan(saisie, 0, false, function (r) {
                const article = Ext.getCmp('str_NAME');
                me.scanEnAttente = saisie;
                me.scanNom = r.produit.nom;
                /* la recherche differee lancee par la frappe du scan ne doit pas partir sur le nom pose ici */
                if (article.doQueryTask) {
                    article.doQueryTask.cancel();
                }
                article.collapse();
                article.setRawValue(r.produit.nom);
                me.etatScan(Ext.String.htmlEncode(r.produit.nom) + (r.infos.lot ? ' — lot ' + Ext.String.htmlEncode(r.infos.lot) : '')
                        + ' : saisissez la quantité puis Entrée', '#1f6fb2');
                Ext.getCmp('int_QUANTITE').focus(true, 50);
            });
        } else {
            me.ajouterScan(saisie, 1);
        }
    },

    ajouterScan: function (saisie, qte) {
        const me = this;
        if (!(qte > 0)) {
            me.etatScan('La quantité doit être supérieure à 0.', '#c0392b');
            return;
        }
        me.appelScan(saisie, qte, true, function (r) {
            me.nameintern = r.orderId;
            me.etatScan('✓ ' + Ext.String.htmlEncode(r.message));
            me.viderSaisieScan();
            me.onRechClick();
            me.getCommandeAmount(r.orderId);
        });
    },

    /** Appel du serveur ; produit inconnu : proposition de creation dans l'ecran ; code ordinaire : recherche habituelle. */
    appelScan: function (saisie, qte, ajouter, suite) {
        const me = this, grossiste = Ext.getCmp('lgGROSSISTEID').getValue();
        if (ajouter && !grossiste) {
            me.etatScan('Choisissez d\'abord le grossiste de la commande.', '#c0392b');
            return;
        }
        Ext.Ajax.request({
            url: '../api/v1/commande/scan-etiquette', method: 'POST', headers: {'Content-Type': 'application/json'},
            params: Ext.JSON.encode({orderId: me.getNameintern(), grossisteId: grossiste || '', statut: str_STATUT, saisie: saisie, qte: qte, ajouter: ajouter}),
            success: function (response) {
                const r = Ext.JSON.decode(response.responseText, true) || {};
                if (!r.success) {
                    me.etatScan(Ext.String.htmlEncode(r.msg || r.message || 'Scan refusé.'), '#c0392b');
                    return;
                }
                if (!r.etendu) {
                    /* code ordinaire : la recherche habituelle reprend */
                    me.etatScan('');
                    Ext.getCmp('str_NAME').doQuery(saisie, true);
                    return;
                }
                if (r.inconnu) {
                    me.proposerCreationScan(saisie, r, qte);
                    return;
                }
                suite(r);
            },
            failure: function () {
                me.etatScan('Le serveur n\'a pas répondu.', '#c0392b');
            }
        });
    },

    /** CIP inconnu : fiche pre-remplie avec l'etiquette (CIP, EAN, designation, prix), dans l'ecran. */
    proposerCreationScan: function (saisie, r, qte) {
        const me = this, i = r.infos;
        me.scanACreer = saisie;
        me.brancherSemblablesScan();
        me.etatScan(Ext.String.htmlEncode(r.message), '#b9770e');
        Ext.getCmp('scanCreationTitre').update('<b>Produit inconnu</b> — informations lues sur l\'étiquette'
                + (i.gro ? ' (' + Ext.String.htmlEncode(i.gro) + ')' : '') + (i.lot ? ', lot ' + Ext.String.htmlEncode(i.lot) : '')
                + (i.per ? ', péremption ' + Ext.String.htmlEncode(i.per) : '') + '. Complétez le prix d\'achat puis créez la fiche.');
        Ext.getCmp('scanCip').setValue(i.cip);
        Ext.getCmp('scanEan').setValue(i.ean);
        Ext.getCmp('scanNom').setValue(i.nom);
        Ext.getCmp('scanPv').setValue(i.prixEntier);
        Ext.getCmp('scanPaf').setValue(null);
        Ext.getCmp('scanQte').setValue(qte > 0 ? qte : 1);
        Ext.getCmp('scanCreationEtat').update('');
        const defaut = function (id, test) {
            const c = Ext.getCmp(id), st = c.getStore();
            const poser = function () {
                if (!c.getValue() && st.getCount()) {
                    const n = st.findBy(test);
                    c.setValue(st.getAt(n >= 0 ? n : 0).get(c.valueField));
                }
            };
            if (st.getCount()) {
                poser();
            } else {
                st.load({callback: poser});
            }
        };
        defaut('scanFamille', function (x) {
            return x.get('libelle') === 'SPECIALITES PUBLIQUES';
        });
        defaut('scanEmplacement', function (x) {
            return x.get('id') === '1';
        });
        defaut('scanTva', function () {
            return false;
        });
        Ext.getCmp('scanCreation').show();
        Ext.getCmp(i.nom ? 'scanPaf' : 'scanNom').focus(true, 100);
        me.semblablesScan.verifier();
    },

    /**
     * Retours du 14/12 : la fiche d'un produit inconnu scanne est comparee a l'existant comme en creation rapide
     * (meme appel serveur : fiches actives et desactivees au nom semblable, au CIP semblable ou au meme CIP). La liste
     * s'affiche sous le formulaire ; s'il y en a une, le bouton demande « Créer quand même ? » et le second clic cree.
     * Toute modification d'un champ remet le bouton a son texte d'origine. Aucune fenetre surgissante.
     */
    brancherSemblablesScan: function () {
        const me = this, g = function (id) {
            return Ext.getCmp(id);
        };
        if (!me.semblablesScan) {
            me.semblablesScan = PrestigeArticleSemblable.brancher({cip: g('scanCip'), nom: g('scanNom'), zone: g('scanCreationEtat'),
                libelleBouton: 'Créer la fiche et ajouter',
                autres: ['scanEan', 'scanPv', 'scanPaf', 'scanFamille', 'scanEmplacement', 'scanTva', 'scanQte'].map(g)});
        }
        me.semblablesScan.reinitialiser();
    },

    fermerCreationScan: function () {
        this.scanACreer = null;
        if (this.semblablesScan) {
            this.semblablesScan.reinitialiser();
        }
        Ext.getCmp('scanCreation').hide();
        this.etatScan('');
        this.viderSaisieScan();
    },

    creerProduitScanne: function () {
        const me = this, v = function (id) {
            return Ext.getCmp(id).getValue();
        }, etat = function (t) {
            Ext.getCmp('scanCreationEtat').update('<span style="color:#c0392b">' + Ext.String.htmlEncode(t) + '</span>');
        };
        const champs = ['scanCip', 'scanNom', 'scanPv', 'scanPaf', 'scanFamille', 'scanEmplacement', 'scanTva', 'scanQte'];
        if (!Ext.Array.every(champs, function (id) {
            return Ext.getCmp(id).isValid();
        })) {
            etat('Complétez les champs en rouge.');
            return;
        }
        if (v('scanPaf') > v('scanPv')) {
            etat('Le prix d\'achat ne peut pas être supérieur au prix de vente.');
            return;
        }
        if (!Ext.getCmp('lgGROSSISTEID').getValue()) {
            etat('Choisissez d\'abord le grossiste de la commande.');
            return;
        }
        /* retours du 14/12 : produit semblable (actif ou desactive) : « Créer quand même ? » dans le bouton. Saisie
           valide : l'ancien message d'erreur s'efface (la liste des semblables est reaffichee par le controle) */
        Ext.getCmp('scanCreationEtat').update('');
        if (me.semblablesScan && !me.semblablesScan.avantEnregistrer(Ext.getCmp('scanCreer'), function () {
            /* reprise apres la recherche : rien si le formulaire a ete ferme (« Annuler ») entre-temps */
            if (me.scanACreer && Ext.getCmp('scanCreation').isVisible()) {
                me.creerProduitScanne();
            }
        })) {
            return;
        }
        Ext.getCmp('scanCreer').disable();
        Ext.Ajax.request({
            url: '../api/v1/fichearticle/enregistrer?mode=create', method: 'POST',
            params: {lg_GROSSISTE_ID: Ext.getCmp('lgGROSSISTEID').getValue(), int_PAT: v('scanPaf'), int_PAF: v('scanPaf'), int_PRICE: v('scanPv'),
                lg_FAMILLEARTICLE_ID: v('scanFamille'), lg_ZONE_GEO_ID: v('scanEmplacement'), str_DESCRIPTION: Ext.String.trim(v('scanNom')),
                int_CIP: Ext.String.trim(v('scanCip')), lg_CODE_TVA_ID: v('scanTva'), int_T: '', int_EAN13: Ext.String.trim(v('scanEan') || ''), str_CODE_REMISE: 0},
            success: function (response) {
                Ext.getCmp('scanCreer').enable();
                const o = Ext.JSON.decode(response.responseText, true) || {};
                if (!o.success || o.success === '0' || o.success === 0) {
                    etat(o.errors || o.msg || 'Création refusée.');
                    return;
                }
                const saisie = me.scanACreer, qte = v('scanQte');
                Ext.getCmp('scanCreation').hide();
                me.scanACreer = null;
                /* la fiche existe : l'etiquette est rejouee (ligne, prix de l'etiquette, lot) */
                me.ajouterScan(saisie, qte);
            },
            failure: function (response) {
                Ext.getCmp('scanCreer').enable();
                etat(response.status === 403 ? 'Vous n\'avez pas le droit de créer un produit.' : 'Le serveur n\'a pas répondu.');
            }
        });
    },


    onAddNewItem: function () {
        const  me = this;
        if (Ext.getCmp('lgGROSSISTEID').getValue() === null) {
            Ext.MessageBox.alert('Error Message', 'Renseignez le Grossiste ');
        } else if (me.saisieLots && !me.sansDemandeLot) {
            /* plan du 21/11, point 16.1 : la petite fenetre du lot, puis l'ajout (avec ou sans lot) */
            testextjs.view.commandemanagement.order.action.LotsCommande.ouvrirSaisie({
                familleId: Ext.getCmp('lg_FAMILLE_ID_VENTE').getValue(), orderId: me.getNameintern(),
                grossisteId: Ext.getCmp('lgGROSSISTEID').getValue(), statut: str_STATUT, qte: Ext.getCmp('int_QUANTITE').getValue()
            }, Ext.getCmp('str_NAME').getRawValue(), function () {
                me.sansDemandeLot = true;
                try {
                    me.onAddNewItem();
                } finally {
                    me.sansDemandeLot = false;
                }
            }, function (data) {
                me.nameintern = data.orderId;
                me.rechargerApresAjout(Ext.getCmp('lg_FAMILLE_ID_VENTE').getValue());
                Ext.getCmp('int_QUANTITE').setValue(1);
                Ext.getCmp('str_NAME').focus(true, 100, function () {
                    Ext.getCmp('str_NAME').setValue("");
                    Ext.getCmp('str_NAME').selectText(0, 1);
                    me.getCommandeAmount(data.orderId);
                });
            }, function () {
                Ext.getCmp('int_QUANTITE').focus(true, 50);
            });
        } else {
            /* retour du 06/12 : meme effet qu'a la vente (VENTE_EFFET_CHARGEMENT) : hors « actuel », pas de boite
               « Veuillez patienter » ni de voile « Chargement » quand tout va bien */
            const familleAjoutee = Ext.getCmp('lg_FAMILLE_ID_VENTE').getValue();
            const attente = PrestigeAjoutDiscret.attendre([Ext.getCmp('str_NAME'), Ext.getCmp('int_QUANTITE'), Ext.getCmp('gridpanelID')]);
            Ext.Ajax.request({
                method: 'POST',
                headers: {'Content-Type': 'application/json'},
                url: '../api/v1/commande/item/add',
                params: Ext.JSON.encode({
                    familleId: familleAjoutee,
                    orderId: me.getNameintern(),
                    grossisteId: Ext.getCmp('lgGROSSISTEID').getValue(),
                    statut: str_STATUT,
                    qte: Ext.getCmp('int_QUANTITE').getValue()
                }),

                success: function (response) {
                    const data = Ext.JSON.decode(response.responseText, true);
                    me.nameintern = data.orderId;

                    attente.hide();
                    me.rechargerApresAjout(familleAjoutee);
                    Ext.getCmp('int_QUANTITE').setValue(1);
                    Ext.getCmp('str_NAME').focus(true, 100, function () {
                        Ext.getCmp('str_NAME').setValue("");
                        Ext.getCmp('str_NAME').selectText(0, 1);
                        me.getCommandeAmount(data.orderId);
                    });

                },
                failure: function (response) {
                    attente.hide();
                    Ext.MessageBox.alert('Error Message', response.responseText);
                }
            });
        }
    },
    onCreateBLClick: function () {
        const me = this;//
        const orderId = me.getOdatasource()?.lg_ORDER_ID ? me.getOdatasource().lg_ORDER_ID : me.getNameintern();
        const  montantAchat = me.getPrixAchat();
        const orderRef = me.getOdatasource()?.str_REF_ORDER ? me.getOdatasource().str_REF_ORDER : me.getOrderRef();
        new testextjs.view.commandemanagement.cmde_passees.action.add({
            idOrder: orderId,
            odatasource: orderRef,
            /* demande du 01/12 : numero de BL lu a l'import, propose dans « NUMERO BL » */
            numeroBl: me.getOdatasource()?.str_REF_BL_IMPORT || '',
            montantachat: montantAchat,
            parentview: this,
            mode: "create",
            titre: "Creation bon de livraison"
        });
    }
});


