/* global Ext */


var Me;
var val;
var listOrderSelected;
var listGrossisteSelected;
Ext.util.Format.decimalSeparator = ',';
Ext.util.Format.thousandSeparator = '.';

function amountformat(val) {
    return Ext.util.Format.number(val, '0,000.');
}

Ext.define('testextjs.view.commandemanagement.order.OrderManager', {
    extend: 'Ext.grid.Panel',
    xtype: 'i_order_manager',

    frame: true,
    animCollapse: false,
    title: 'Liste des commandes en cours ',
    plain: true,
    maximizable: true,
    closable: false,
    requires: ['testextjs.view.commandemanagement.bonlivraison.ImportXLS', 'testextjs.view.commandemanagement.order.EnvoiPharmaMl',
        'testextjs.view.commandemanagement.bonlivraison.ImportBlMasse', 'testextjs.view.commandemanagement.bonlivraison.CreationBlImportes'],

    initComponent: function () {

        Me = this;
        listOrderSelected = [];
        listGrossisteSelected = [];
        let itemsPerPage = 18;
        const store_order = new Ext.data.Store({
            model: 'testextjs.model.Order',
            pageSize: itemsPerPage,
            autoLoad: true,
            proxy: {
                type: 'ajax',
                url: '../api/v1/commande/list',
                reader: {
                    type: 'json',
                    root: 'data',
                    totalProperty: 'total'
                },
                timeout: 180000
            }

        });

        Ext.apply(this, {
            width: '98%',
            height: valheight,
            store: store_order,
            id: 'OderGrid',
            columns: [
                {
                    header: 'lg_ORDER_ID',
                    dataIndex: 'lg_ORDER_ID',
                    hidden: true,
                    flex: 1,
                    editor: {
                        allowBlank: false
                    }

                },

                {
                    header: '',
                    dataIndex: 'lg_GROSSISTE_ID',
                    flex: 1,
                    hidden: true
                },
                {
                    header: 'Ref.',
                    dataIndex: 'str_REF_ORDER',
                    flex: 1,
                    /* ecran etroit : la liste defile plutot que d'ecraser la colonne (reference entiere) */
                    minWidth: 130
                },
                {
                    /* demande du 01/12 : numero de BL lu dans le fichier importe (DPCI, UBIPHARM) ; vide sinon */
                    header: 'N° BL',
                    dataIndex: 'str_REF_BL_IMPORT',
                    itemId: 'colNumeroBl',
                    width: 116,
                    renderer: function (value) {
                        return Ext.String.htmlEncode(value || '');
                    }
                },
                {
                    header: 'Grossiste',
                    dataIndex: 'str_GROSSISTE_LIBELLE',
                    flex: 1,
                    minWidth: 110,
                    renderer: function (value) {
                        return '<div style="font-weight: bold; color: purple;">' + value + '</div>';
                    }
                },

                {
                    /* Retours du 08/10 : statut du dernier envoi PharmaML (info-bulle : date et detail) */
                    header: 'PharmaML',
                    dataIndex: 'str_ENVOI_PHARMAML',
                    itemId: 'colEnvoiPharmaml',
                    /* statut et pastille « n à décider » entiers (a 144 px la pastille etait coupee et ne se cliquait
                       plus) ; la liste defile en largeur, les icones de ligne restent atteignables */
                    width: 168,
                    renderer: function (v, meta, r) {
                        return testextjs.view.commandemanagement.order.EnvoiPharmaMl.rendu(v, meta, r);
                    }
                },
                {
                    /* retours du 08/10 (10) : avancement chez le grossiste (tableau 11) */
                    header: 'Avancement',
                    dataIndex: 'str_AVANCEMENT',
                    itemId: 'colAvancement',
                    width: 132,
                    renderer: function (v, meta, r) {
                        return testextjs.view.commandemanagement.order.EnvoiPharmaMl.renduAvancement(v, meta, r);
                    }
                },
                {
                    header: 'Nbre.Ligne',
                    dataIndex: 'int_LINE',
                    /* retours du 08/10 (10) : largeurs fixes pour les chiffres (colonnes PharmaML et Avancement) */
                    width: 84,
                    align: 'right',
                    renderer: function (value) {
                        return '<div style="font-weight: bold; color: green;">' + value + '</div>';
                    }
                },

                {
                    header: 'Nbre.Produits',
                    dataIndex: 'int_NBRE_PRODUIT',
                    width: 104,
                    align: 'right',
                },
                {
                    header: 'P.ACHAT',
                    dataIndex: 'PRIX_ACHAT_TOTAL',
                    width: 92,
                    renderer: amountformat,
                    align: 'right',
                     renderer: function (value) {
                         return '<span style="color:blue; font-weight:bold; font-size:1em;">' + amountformat(value) + '</span>';            
                    }
                },
                {
                    header: 'P.VENTE',
                    dataIndex: 'PRIX_VENTE_TOTAL',
                    width: 92,
                    align: 'right',
                     renderer: function (value) {
                         return '<span style="color:red; font-weight:bold; font-size:1em;">' + amountformat(value) + '</span>';            
                    }
                },
                {
                    header: 'Op&eacute;rateur',
                    dataIndex: 'lg_USER_ID',
                    align: 'center',
                    flex: 1,
                    minWidth: 90
                },
                {
                    /* Retours du 08/10 : date et heure dans une seule colonne (place pour le statut PharmaML) */
                    header: 'Date',
                    dataIndex: 'dt_CREATED',
                    itemId: 'colDateHeure',
                    width: 152,
                    renderer: function (value, meta, r) {
                        return '<span style="color:green; font-weight:bold; font-size:1em;">' + Ext.String.htmlEncode(value || '')
                                + (r.get('dt_UPDATED') ? ' ' + Ext.String.htmlEncode(r.get('dt_UPDATED')) : '') + '</span>';
                    }
                },
                {
                    text: '',
                    width: 30,
                    dataIndex: 'isChecked',
                    xtype: 'checkcolumn',
                    listeners: {
                        checkChange: this.onCheckChange
                    }

                },
                {
                    xtype: 'actioncolumn',
                    /* largeur de ses 12 icones (28 px chacune) : en « flex », la cellule coupait les dernieres
                       (Modifier, Cloner, Supprimer), hors de portee sans barre de defilement. Les separateurs '-'
                       etaient des images vides de 16 px chacune. */
                    width: 12 * 28 + 8,
                    sortable: false,
                    menuDisabled: true,
                    items: [

                        {
                            icon: 'resources/images/icons/order_tracking.png',
                            tooltip: 'ENVOI PAR PHARMAML',
                            scope: this,
                            hidden: true,
                            handler: this.envoiPharmaML
                        },

                        {
                            /* Retours du 08/10 : reponse PharmaML en attente, recuperee depuis la ligne */
                            iconCls: 'act-ico act-telecharger',
                            tooltip: 'Récupérer la réponse PharmaML (interroge le grossiste de cette commande)',
                            scope: this,
                            getClass: function (v, meta, rec) {
                                return testextjs.view.commandemanagement.order.EnvoiPharmaMl.classeRecuperer(v, meta, rec);
                            },
                            handler: this.recupererReponseLigne
                        },
                        {
                            /* Retours du 08/10 : voir la reponse du grossiste sans ouvrir le fichier XML */
                            iconCls: 'act-ico act-voir',
                            tooltip: 'Voir la réponse du grossiste (livré, rupture, motif, prix annoncés)',
                            getClass: function (v, meta, rec) {
                                return testextjs.view.commandemanagement.order.EnvoiPharmaMl.classeVoirReponse(v, meta, rec);
                            },
                            handler: function (grid, rowIndex) {
                                var rec = grid.getStore().getAt(rowIndex);
                                testextjs.view.commandemanagement.order.EnvoiPharmaMl.voirReponse(rec.get('lg_ORDER_ID'), rec.get('str_REF_ORDER'));
                            }
                        },
                        {
                            icon: 'resources/images/icons/fam/folder_go.png',
                            tooltip: 'Créer le bon de livraisson',
                            scope: this,
                            handler: this.onCreateBLClick
                        },
                        {
                            icon: 'resources/images/icons/fam/printer.png',
                            tooltip: 'Imprimer',
                            scope: this,
                            handler: this.onbtnprint
                        },
                        {
                            icon: 'resources/images/icons/fam/upload_icone.png',
                            tooltip: 'Importer la reponse du grossiste',
                            scope: this,
                            handler: this.onEditOrderByImportClick
                        },
                        {
                            icon: 'resources/images/icons/fam/coches.png',
                            tooltip: 'Réconcilier les produits non reconnus',
                            scope: this,
                            handler: this.onReconcilierClick
                        },
                        {
                            icon: 'resources/images/icons/fam/excel_csv.png',
                            tooltip: 'Generer le fichier CSV de la commande',
                            scope: this,
                            handler: this.onbtnexport
                        },
                        {
                            //icon: 'resources/images/icons/fam/exceller.png',
                            tooltip: 'Exporter la commande en Excel (détails produits)',
                            scope: this,
                            handler: this.onbtnExportExcel,
                            iconCls: 'export_excel_icon'
                        },
                        {
                            icon: 'resources/images/icons/fam/page_white_edit.png',
                            tooltip: 'Modifier',
                            scope: this,
                            handler: this.onManageDetailsClick
                        },
                        {
                            icon: 'resources/images/icons/fam/page_copy.png',
                            tooltip: 'Cloner la commande',
                            scope: this,
                            handler: this.onCloneCommandeClick
                        },
                        {
                            icon: 'resources/images/icons/fam/delete.gif',
                            tooltip: 'Supprimer',
                            scope: this,
                            handler: this.onRemoveClick
                        }
                         

                    ]
                }

            ],
            selModel: {
                selType: 'cellmodel'
            },
            /* retours du 08/10 (11) : alertes reglementaires / commerciales PharmaML non lues */
            dockedItems: [{xtype: 'component', dock: 'top', itemId: 'bandeauAlertesPml', hidden: true, margin: '4 4 2 4'}],
            tbar: [
                {
                    text: 'NOUVELLE COMMANDE',
                    scope: this,
                    iconCls: 'addicon',
                    cls: 'btn-primaryb',
                    handler: this.onAddClick
                }, '-',
                {
                    xtype: 'textfield',
                    id: 'rechecher',
                    name: 'suggestion',
                    emptyText: 'Recherche',
                    listeners: {
                        'render': function (cmp) {
                            cmp.getEl().on('keypress', function (e) {
                                if (e.getKey() === e.ENTER) {
                                    /* la liste de ce champ, pas la globale Me (reprise par d'autres ecrans) */
                                    cmp.up('i_order_manager').onRechClick();

                                }
                            });
                        }
                    }
                },
                {
                    text: 'RECHERCHER',
                    tooltip: 'rechercher',
                    scope: this,
                    iconCls: 'searchicon',
                    handler: this.onRechClick
                }, '-',
                {
                    /* retours du 08/10 (12) : libelles raccourcis, la barre tient dans l'ecran a onglets */
                    text: 'IMPORTER UNE COMMANDE',
                    tooltip: 'Importer une nouvelle commande',
                    scope: this,
                    iconCls: 'importicon',
                    cls: 'btn-primary',
                    handler: function () {
                        new testextjs.view.commandemanagement.bonlivraison.ImportXLS();
                    }
                },
                {
                    /* demande du 01/12 (lot B) : une commande par numero de BL ; affiche seulement avec le droit
                       « Import de BL en masse » (P_IMPORT_BL_MASSE, que seul le super administrateur accorde) */
                    text: 'IMPORTER DES BL',
                    itemId: 'btnImporterDesBl',
                    tooltip: 'Importer un fichier de plusieurs BL (DPCI, UBIPHARM, COPHARMED) : une commande par numéro de BL',
                    iconCls: 'importicon',
                    cls: 'btn-primary',
                    hidden: true,
                    handler: function () {
                        Ext.create('testextjs.view.commandemanagement.bonlivraison.ImportBlMasse');
                    }
                }, {
                    /* demande du 01/12 (lot C) : bons de livraison des commandes importees, crees en lot ; meme droit */
                    text: 'CRÉER LES BL IMPORTÉS',
                    itemId: 'btnCreerBlImportes',
                    tooltip: 'Créer en une fois les bons de livraison des commandes importées avec un numéro de BL (HT et TVA de la facture)',
                    iconCls: 'importicon',
                    hidden: true,
                    handler: function () {
                        Ext.create('testextjs.view.commandemanagement.bonlivraison.CreationBlImportes');
                    }
                }, '-',
                /* Retours du 09/10 (3) : bouton « VÉRIFIER L'IMPORT » (vérification du fichier importé) retiré */
                {
                    text: 'FUSIONNER DES COMMANDES',
                    iconCls: 'fusionicon',
                    scope: this,
                    handler: this.funsionCommande
                },
                {
                    /* Retours du 08/10 : reponses PharmaML differees (le grossiste repond « FIN_SERVICE » puis met la
                     * reponse a disposition : specification v4.8 § 4.1.3) */
                    text: 'RÉPONSES PHARMAML',
                    itemId: 'btnReponsesPharmaml',
                    iconCls: 'refresh',
                    tooltip: 'Récupère les réponses que les grossistes n\'ont pas données tout de suite (quantités livrées, ruptures). '
                            + 'Elles sont aussi récupérées automatiquement toutes les 5 minutes.',
                    scope: this,
                    handler: this.reponsesPharmaML
                }
            ],
            bbar: {
                xtype: 'pagingtoolbar',
                pageSize: itemsPerPage,
                store: store_order,
                displayInfo: true,
                plugins: new Ext.ux.ProgressBarPager()
            }
        });

        this.callParent();
        this.on('afterrender', this.chargerAlertesPml, this);
        this.on('afterrender', this.droitImportBl, this);
        /* retours du 08/10 (7) : pastille « n a decider » -> equivalents proposes de cette commande */
        this.on('cellclick', function (view, td, ci, rec, tr, ri, e) {
            if (e && e.getTarget && e.getTarget('[data-demander-avancement]')) {
                e.preventDefault();
                var liste = this;
                testextjs.view.commandemanagement.order.EnvoiPharmaMl.demanderAvancement(rec.get('lg_ORDER_ID'), rec.get('str_REF_ORDER'), function () {
                    liste.getStore().reload();
                });
                return false;
            }
            if (e && e.getTarget && e.getTarget('[data-a-decider]')) {
                testextjs.view.commandemanagement.order.EnvoiPharmaMl.ouvrirPropositions(rec.get('str_REF_ORDER'));
                return false;
            }
        });

        this.on('afterlayout', this.loadStore, this, {
            delay: 1,
            single: true
        });


    },
    loadStore: function () {
        this.getStore().load();
    },

    onbtncheckimport: function () {
        new testextjs.view.commandemanagement.order.action.importOrder({
            odatasource: 'TABLE_ORDER',
            parentview: this,
            mode: "checkimportfile",
            titre: "Verification de l'importation des differents articles de l'officine"
        });
    },

    onEditOrderByImportClick: function (grid, rowIndex) {
        const rec = grid.getStore().getAt(rowIndex);
        new testextjs.view.commandemanagement.order.action.importOrder({
            odatasource: rec.data,
            parentview: this,
            mode: "importfileUpdate",
            titre: "Importation de la commande  [" + rec.get('str_REF_ORDER') + "]"
        });
    },
    onManageDetailsClick: function (grid, rowIndex) {
        const rec = grid.getStore().getAt(rowIndex);
        const xtype = "ordermanagerlist";

        testextjs.app.getController('App').onLoadNewComponentWithDataSource(xtype, "Modifier les informations de la commande", rec.get('lg_ORDER_ID'), rec.data);
    },
    onbtnprint: function (grid, rowIndex) {

        const rec = grid.getStore().getAt(rowIndex);

        PrestigeConfirmation.ligne('Message', 'Imprimer la commande en cours?', function () {
                        Me.onPdfClick(rec);

                    });

    },
    onPdfClick: function (rec) {

        const linkUrl = '../EditionCommandeServlet?orderId=' + rec.get('lg_ORDER_ID') + '&refCommande=' + rec.get('str_REF_ORDER');

        window.open(linkUrl);

    },
    onAddClick: function () {
        const xtype = "ordermanagerlist";
        testextjs.app.getController('App').onLoadNewComponentWithDataSource(xtype, "Ajouter les articles a une commande", "0", "is_Process");
    },

    envoiPharmaML: function (grid, rowIndex) {
        const record = grid.getStore().getAt(rowIndex);
        /* retours du 10/10 : envoi en arriere-plan, l'ecran reste utilisable pendant la reponse du grossiste */
        testextjs.view.commandemanagement.order.EnvoiPharmaMl.suivre('../api/v1/pharma/' + encodeURIComponent(record.get('lg_ORDER_ID')) + '/envoi',
                'Commande ' + (record.get('str_REF_ORDER') || ''), function (result) {
                let message;
                if (result.success && result.enAttente) {
                    message = result.msg; /* recue par le grossiste, reponse differee */
                } else if (result.success) {
                    message = result.nbreproduit + '/' + result.totalProduit + ' produit(s) pris en compte';
                    if (result.nbrerupture > 0) {
                        message += ', ' + result.nbrerupture + ' produit(s) en rupture';
                    }
                } else {
                    /* le vrai motif (refus du grossiste, serveur injoignable, deja envoyee...) au lieu de « ERROR » */
                    message = result.msg || 'Envoi impossible.';
                }
                Ext.MessageBox.show({
                    title: result.success ? 'Envoi PharmaML' : 'Envoi PharmaML impossible',
                    width: 520,
                    msg: Ext.String.htmlEncode(message),
                    buttons: Ext.MessageBox.OK,
                    icon: result.success ? Ext.MessageBox.INFO : Ext.MessageBox.ERROR
                });
                grid.getStore().reload();
            });
    },

    /*
     * Bouton du haut : tous les grossistes ayant un envoi en attente. Le protocole ne permet pas de demander la reponse
     * d'une seule commande : le grossiste rend ses reponses en attente une par une (voir EnvoiPharmaMl.js).
     */
    reponsesPharmaML: function () {
        const me = this;
        testextjs.view.commandemanagement.order.EnvoiPharmaMl.recuperer(null, function () {
            me.getStore().reload();
            me.chargerAlertesPml();
        });
    },

    /* Retours du 08/10 (11) : bandeau des alertes PharmaML non lues, lien vers l'onglet Alertes. */
    chargerAlertesPml: function () {
        const me = this;
        Ext.Ajax.request({
            url: '../api/v1/pharma/alertes?nonLues=true', method: 'GET',
            success: function (r) {
                const o = Ext.decode(r.responseText, true) || {}, b = me.down('#bandeauAlertesPml');
                if (!b || b.isDestroyed) {
                    return;
                }
                const data = o.data || [];
                if (!data.length) {
                    b.hide();
                    return;
                }
                let regl = 0, arret = 0;
                Ext.each(data, function (a) {
                    regl += a.type === 'REGLEMENTAIRE' ? 1 : 0;
                    arret += a.arretImmediat ? 1 : 0;
                });
                const enc = Ext.String.htmlEncode, premiere = data[0];
                b.update('<div class="alerte-pml-bandeau' + (regl ? '' : ' commerciale') + '">'
                        + '<span class="alerte-pml-type' + (regl ? '' : ' commerciale') + '">' + data.length + '</span>'
                        + '<span>' + data.length + ' alerte(s) PharmaML non lue(s)' + (regl ? ', dont ' + regl + ' réglementaire(s)' : '')
                        + (arret ? ' · <b>' + arret + ' arrêt(s) immédiat(s)</b>' : '') + ' · ' + enc(premiere.designation || premiere.motif || '') + '</span>'
                        + '<a href="#" data-ouvrir-alertes="1" onclick="return false;">Voir les alertes</a></div>');
                b.show();
                const lien = b.getEl().down('[data-ouvrir-alertes]');
                if (lien) {
                    lien.on('click', function () {
                        /* retours du 08/10 (12) : dans l'ecran a onglets, on change simplement d'onglet */
                        const hub = me.up('commandesencours');
                        if (hub) {
                            hub.afficher('alertes');
                            return;
                        }
                        testextjs.view.pharmaml.Rupturepharma.ongletDemande = 'ongletAlertes';
                        const ouvert = Ext.ComponentQuery.query('rupturepharma')[0];
                        testextjs.app.getController('App').onLoadNewComponent('rupturepharma', 'Liste des ruptures', '');
                        Ext.defer(function () {
                            const e = Ext.ComponentQuery.query('rupturepharma')[0];
                            if (e && (e === ouvert || testextjs.view.pharmaml.Rupturepharma.ongletDemande)) {
                                testextjs.view.pharmaml.Rupturepharma.ongletDemande = null;
                                e.ouvrirOnglet('ongletAlertes');
                            }
                        }, 300);
                    });
                }
            }
        });
    },

    /* Retours du 08/10 : la meme recuperation depuis la ligne, pour le grossiste de cette commande. */
    recupererReponseLigne: function (grid, rowIndex) {
        const me = this, rec = grid.getStore().getAt(rowIndex);
        testextjs.view.commandemanagement.order.EnvoiPharmaMl.recuperer(rec.get('lg_GROSSISTE_ID'), function () {
            me.getStore().reload();
        });
    },

    onbtnexport: function (grid, rowIndex) {
        PrestigeConfirmation.ligne('Message', 'Voulez-vous generer le fichier CSV de la commande?', function () {
                        const rec = grid.getStore().getAt(rowIndex);
                        window.location = '../api/v1/commande/export-csv?id=' + rec.get('lg_ORDER_ID');

                    });
    },
    onReconcilierClick: function (grid, rowIndex) {
        const rec = grid.getStore().getAt(rowIndex);
        const orderId = rec.get('lg_ORDER_ID');
        const parentGrid = grid;
        /* verrou du double clic (15/10) : une seule fenetre de reconciliation */
        const fin = window.PrestigeChargement ? PrestigeChargement.verrou('reconcilier', grid, 'Ouverture de la réconciliation') : Ext.emptyFn;
        if (!fin) {
            return;
        }
        Ext.Ajax.request({
            url: '../commande?action=reconciliation&orderId=' + orderId,
            method: 'GET',
            callback: fin,
            success: function (response) {
                var res = Ext.JSON.decode(response.responseText, true);
                /* demande du 16/12 (suivi, point 2) : les lignes associees reviennent, pour pouvoir les defaire */
                var lignes = res && res.success ? (res.nonReconnus || []).concat(res.associees || []) : [];
                if (lignes.length > 0) {
                    Ext.create('testextjs.view.commandemanagement.bonlivraison.ReconciliationPanel', {
                        orderId: orderId,
                        grossisteId: res.grossisteId,
                        nonReconnus: lignes,
                        nbReconnus: res.nbReconnus || 0,
                        nbTotal: res.nbTotal || 0,
                        csvLink: res.csvFile ? '../VericationCommande?fileName=' + res.csvFile : null,
                        parentGrid: parentGrid
                    }).show();
                } else {
                    Ext.MessageBox.alert('Information',
                            'Aucun produit non reconnu à traiter pour cette commande.');
                }
            },
            failure: function () {
                Ext.MessageBox.alert('Erreur',
                        'Impossible de récupérer les produits non reconnus de cette commande.');
            }
        });
    },
    /* confirmation dans l'icone (« Confirmer ? »), plus de fenetre ; resultat affiche dans la page */
    onRemoveClick: function (grid, rowIndex, colIndex, item, e) {
        const rec = grid.getStore().getAt(rowIndex);
        PrestigeConfirmation.icone(e.getTarget(), 'Confirmer ?', function () {
            testextjs.app.getController('App').ShowWaitingProcess();
            Ext.Ajax.request({
                method: 'DELETE',
                timeout: 240000,
                url: '../api/v1/commande/order/' + rec.get('lg_ORDER_ID'),
                success: function () {
                    testextjs.app.getController('App').StopWaitingProcess();
                    /* plan du 15/12, point 3 : plus de message de reussite, la liste le montre */
                    grid.getStore().reload();
                },
                failure: function (response) {
                    testextjs.app.getController('App').StopWaitingProcess();
                    const r = Ext.JSON.decode(response.responseText, true);
                    PrestigeToast.afficher((r && r.msg) || 'La commande n\'a pas pu être supprimée.', {niveau: 'erreur', titre: 'Suppression'});
                }
            });
        });
    },
    onRechClick: function () {
        this.getStore().load({
            params: {
                /* getValue : le texte tape ; .value n'est a jour que 50 ms apres la derniere touche (Entree juste apres
                   la frappe, douchette : l'ancienne recherche partait) */
                query: Ext.getCmp('rechecher').getValue()
            }
        });

    },
    onCheckChange: function (column, rowIndex, checked, eOpts) {
        Array.prototype.unset = function (val) {
            let index = this.indexOf(val);
            if (index > -1) {
                this.splice(index, 1);
            }
        };
        const store = Ext.getCmp('OderGrid').getStore();
        const rec = store.getAt(rowIndex);

        if (checked === true) {
            if (listOrderSelected.length === 0) {
                listOrderSelected.push(rec.get('lg_ORDER_ID'));
                listGrossisteSelected.push(rec.get('lg_GROSSISTE_ID'));
            } else {
                if (listGrossisteSelected.indexOf(rec.get('lg_GROSSISTE_ID')) < 0) {
                    Ext.MessageBox.alert('Avertissement', "Veuillez s&eacute;lectionner une commande du m&ecirc;me grossiste");
                    rec.set('isChecked', false);
                } else {
                    listOrderSelected.push(rec.get('lg_ORDER_ID'));
                    listGrossisteSelected.push(rec.get('lg_GROSSISTE_ID'));
                }

            }
        } else {
            listOrderSelected.unset(rec.get('lg_ORDER_ID'));
            listGrossisteSelected.unset(rec.get('lg_GROSSISTE_ID'));

        }

    },
    funsionCommande: function () {
        if (listOrderSelected.length >= 2) {
            testextjs.app.getController('App').ShowWaitingProcess();
            Ext.Ajax.request({
                method: 'POST',
                headers: {'Content-Type': 'application/json'},
                url: '../api/v1/commande/merge-order',
                timeout: 2400000,
                params: Ext.JSON.encode({

                    orderId: listOrderSelected
                }),
                success: function (response) {
                    testextjs.app.getController('App').StopWaitingProcess();
                    Ext.MessageBox.alert('Info', "Fusion effectu&eacute;e avec succ&egrave;s");
                    listGrossisteSelected = [];
                    listOrderSelected = [];
                    Ext.getCmp('OderGrid').getStore().load();

                },
                failure: function (response) {
                    testextjs.app.getController('App').StopWaitingProcess();
                    listGrossisteSelected = [];
                    listOrderSelected = [];
                    Ext.MessageBox.alert('Error Message', "La fusion a &eacute;chou&eacute;e ");
                    Ext.getCmp('OderGrid').getStore().load();
                }

            });
        } else {
            Ext.MessageBox.alert('Avertissement', "Veuillez s&eacute;lectionner au moins deux commandes du m&ecirc;me grossiste");
        }

    },
    /* demande du 01/12 (lot B) : bouton « IMPORTER DES BL » affiche seulement avec le droit */
    droitImportBl: function () {
        var liste = this;
        Ext.Ajax.request({
            url: '../api/v1/commande/import-bl/autorisation',
            method: 'GET',
            success: function (resp) {
                var r = Ext.JSON.decode(resp.responseText, true) || {};
                Ext.each(['#btnImporterDesBl', '#btnCreerBlImportes'], function (id) {
                    var b = liste.down(id);
                    if (b && !b.isDestroyed) {
                        b.setVisible(r.authorize === true);
                    }
                });
            }
        });
    },
    onCreateBLClick: function (grid, rowIndex) {
        const rec = grid.getStore().getAt(rowIndex);
        new testextjs.view.commandemanagement.cmde_passees.action.add({
            idOrder: rec.get('lg_ORDER_ID'),
            /* demande du 01/12 : numero de BL lu a l'import, propose dans « NUMERO BL » */
            numeroBl: rec.get('str_REF_BL_IMPORT'),
            odatasource: rec.get('str_REF_ORDER'),
            montantachat: rec.get('PRIX_ACHAT_TOTAL'),
            parentview: this,
            mode: "create",
            titre: "Creation bon de livraison"
        });
    },
    
    onbtnExportExcel: function (grid, rowIndex) {
    PrestigeConfirmation.ligne('Export Excel', 'Voulez-vous générer le fichier Excel (détail des produits) de la commande ?', function () {
                const rec = grid.getStore().getAt(rowIndex);
                window.location =
                    '../api/v1/commande/export-excel-details?id=' + rec.get('lg_ORDER_ID');
            });
},

onCloneCommandeClick: function (grid, rowIndex) {
    const me = this;
    const rec = grid.getStore().getAt(rowIndex);

    if (!rec) {
        Ext.Msg.alert('Erreur', 'Impossible de retrouver la commande sélectionnée.');
        return;
    }

    const commandeId = rec.get('lg_ORDER_ID') || rec.get('lgORDERID');

    if (!commandeId) {
        Ext.Msg.alert('Erreur', 'Identifiant de la commande introuvable.');
        return;
    }

    Ext.MessageBox.confirm(
            'Confirmation',
            'Voulez-vous cloner cette commande ?',
            function (btn) {
                if (btn !== 'yes') {
                    return;
                }

                Ext.Ajax.request({
                    url: '../api/v1/commande/clone-commande/' + commandeId,
                    method: 'PUT',
                    success: function (response) {
                        let result = {};

                        try {
                            result = Ext.decode(response.responseText);
                        } catch (e) {
                            Ext.Msg.alert('Erreur', 'Réponse serveur invalide.');
                            return;
                        }

                        if (result.success) {
                            const ref = result.data && result.data.str_REF_ORDER
                                    ? result.data.str_REF_ORDER
                                    : '';

                            Ext.Msg.alert(
                                    'Succès',
                                    ref
                                            ? 'Commande clonée avec succès. Nouvelle référence : ' + ref
                                            : 'Commande clonée avec succès.'
                            );

                            grid.getStore().reload();
                        } else {
                            Ext.Msg.alert('Erreur', result.msg || 'Erreur lors du clonage de la commande.');
                        }
                    },
                    failure: function () {
                        Ext.Msg.alert('Erreur', 'Erreur de communication avec le serveur.');
                    }
                });
            }
    );
}

});