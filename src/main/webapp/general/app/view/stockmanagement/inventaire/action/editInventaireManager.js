/* global Ext */

var url_services_transaction_inventaire = '../webservices/stockmanagement/inventaire/ws_transactions.jsp?mode=';
var url_services_data_zonegeo_inventaire = '../webservices/configmanagement/zonegeographique/ws_data_inventaire.jsp';
var url_services_data_famillearticle_inventaire = '../webservices/configmanagement/famillearticle/ws_data_inventaire.jsp';
var url_services_data_grossiste_inventaire = '../webservices/configmanagement/grossiste/ws_data_inventaire.jsp';
var url_services_pdf_fiche_inventaire = '../webservices/stockmanagement/inventaire/ws_generate_pdf.jsp';
var url_services_data_parameter = '../webservices/sm_user/parameter/ws_data.jsp';
var url_services_data_utilisateur = '../webservices/sm_user/utilisateur/ws_data.jsp';

var url_services_data_inventaire_famille;
var KEY_MAX_VALUE_INVENTAIRE = 0;
var Me;
var Omode;
var ref;

var my_view_title;
var str_NAME_FILE = "";
var ref_vente;
var columnindex, rowindex, int_NUMBER_INIT;
var firstTime = 0;
var currentrowindex = 0, selectedrowindex;
Ext.util.Format.decimalSeparator = ',';
Ext.util.Format.thousandSeparator = '.';
function amountformat(val) {
    return Ext.util.Format.number(val, '0,000.');
}


Ext.define('testextjs.view.stockmanagement.inventaire.action.editInventaireManager', {
    extend: 'Ext.form.Panel',
    requires: [
        'Ext.selection.CellModel',
        'Ext.grid.*',
        'Ext.form.*',
        'Ext.layout.container.Column',
        'testextjs.model.Famille',
        'testextjs.controller.LaborexWorkFlow',
        'testextjs.view.configmanagement.client.ClientManager',
        'testextjs.view.sm_user.dovente.action.addtp'
    ],
    config: {
        odatasource: '',
        parentview: '',
        mode: '',
        titre: '',
        plain: true,
        maximizable: true,
//        tools: [{type: "pin"}],
        closable: false,
        nameintern: ''
    },
    xtype: 'editinventaireManager',
    id: 'editinventaireManagerID',
    frame: true,
    title: 'Edition d\'un inventaire',
    bodyPadding: 5,
    layout: 'column',
    initComponent: function () {

        Me = this;
        currentrowindex = 0;
        firstTime = 0;
        rowindex = 0;
        selectedrowindex = 0;
        this.addKeyMap();

        var lg_ZONE_GEO_ID = "";
        var lg_FAMILLEARTICLE_ID = "";
        var lg_GROSSISTE_ID = "";

        ref_vente = "";
        this.title = this.getTitre();

        // my_view_title est compare a des libelles EXACTS plus loin dans l'ecran : il doit garder
        // le titre d'origine, sans la pastille ajoutee juste apres.
        my_view_title = this.title;

        // Un inventaire de RESERVE se distingue visuellement : contour et en-tete oranges, et une
        // pastille RESERVE dans le titre. Se tromper de fiche fait compter le mauvais stock. La
        // fiche de rayon n'est pas touchee : ni classe, ni pastille.
        if (this.getOdatasource() && this.getOdatasource().str_TYPE === 'reserve') {
            this.addCls('inventaire-reserve');
            this.title += ' <span class="inventaire-reserve-etiquette">R&Eacute;SERVE</span>';
        }

        ref_vente = this.getNameintern();
        if (this.getNameintern() === "0") {
            ref = this.getNameintern();
        } else {
            ref = this.getOdatasource().lg_INVENTAIRE_ID;
        }

        if (my_view_title === "by_cloturer_vente_add") {
            ref = ref_add;
        }

        /* l'impression n'est autorisee que sur un inventaire en cours */
        var isInventaireCloture = false;
        try {
            isInventaireCloture = (this.getOdatasource().etat === 'is_Closed');
        } catch (e) {
        }
        /* retour du 13/12 : un inventaire cloture s'ouvre en consultation (lecture seule) : filtres, recherche et
         * impressions, mais ni saisie, ni import, ni actualisation du stock, ni cloture. Le serveur refuse aussi. */
        Me.consultation = isInventaireCloture;



        url_services_data_inventaire_famille = '../api/v1/inventaire/detail?lg_INVENTAIRE_ID=' + ref;

        var itemsPerPage = 20;
        var itemsPerPageGrid = 30;


        var store_type = new Ext.data.Store({
            fields: ['str_TYPE', 'str_desc'],
            /* 'NEGATIF' : articles dont la quantite retenue par l'inventaire est encore negative.
             * Une ligne non comptee porte toujours le stock machine du depart : ces articles
             * resteront en stock negatif si l'inventaire est cloture en l'etat. */
            data: [{str_TYPE: 'ALL', str_desc: 'Tous'}, {str_TYPE: 'MANQUANT', str_desc: 'Articles manquants'}, {str_TYPE: 'SURPLUS', str_desc: 'Articles surplus'}, {str_TYPE: 'MANQUANTSURPLUS', str_desc: 'Tous les ecarts'}, {str_TYPE: 'ALERTE', str_desc: 'Articles alertes'}, {str_TYPE: 'TOUCHE', str_desc: 'Articles inventoriés'}, {str_TYPE: 'NONTOUCHE', str_desc: 'Articles non inventoriés'}, {str_TYPE: 'NEGATIF', str_desc: 'Articles encore négatifs'}, {str_TYPE: 'PAF_SUP_PV', str_desc: 'Prix achat > prix vente'}, {str_TYPE: 'VENDUS_APRES', str_desc: 'Vendus après la création de l\'inventaire'}, {str_TYPE: 'COMMENTE', str_desc: 'Lignes commentées'}]
        });

        var store_grossiste = new Ext.data.Store({
            model: 'testextjs.model.Grossiste',
            pageSize: itemsPerPage,
            autoLoad: false,
            proxy: {
                type: 'ajax',
                url: '../api/v1/inventaire/criteres?axe=GROSSISTE&lg_INVENTAIRE_ID=' + ref,
                reader: {
                    type: 'json',
                    root: 'results',
                    totalProperty: 'total'
                }
            }

        });

        var store_zonegeo = new Ext.data.Store({
            model: 'testextjs.model.ZoneGeographique',
            pageSize: itemsPerPage,
            autoLoad: false,
            proxy: {
                type: 'ajax',
                url: '../api/v1/inventaire/criteres?axe=ZONE&lg_INVENTAIRE_ID=' + ref,
                reader: {
                    type: 'json',
                    root: 'results',
                    totalProperty: 'total'
                }
            }
//            autoLoad: true

        });

        var store_utilisateur = new Ext.data.Store({
            model: 'testextjs.model.Utilisateur',
            pageSize: itemsPerPage,
            autoLoad: false,
            proxy: {
                type: 'ajax',
                url: '../api/v1/inventaire/criteres?axe=UTILISATEUR&lg_INVENTAIRE_ID=' + ref,
                reader: {
                    type: 'json',
                    root: 'results',
                    totalProperty: 'total'
                }
            }
        });


        var store_famillearticle = new Ext.data.Store({
            model: 'testextjs.model.FamilleArticle',
            pageSize: itemsPerPage,
            autoLoad: false,
            proxy: {
                type: 'ajax',
                url: '../api/v1/inventaire/criteres?axe=FAMILLE&lg_INVENTAIRE_ID=' + ref,
                reader: {
                    type: 'json',
                    root: 'results',
                    totalProperty: 'total'

                }
            }
        });


        var groupChamp = 'lg_ZONE_GEO_ID';
        if (this.getOdatasource().str_TYPE == "famille") {
            groupChamp = 'lg_FAMILLEARTICLE_ID';
        } else if (this.getOdatasource().str_TYPE == "grossiste") {
            groupChamp = 'lg_GROSSISTE_ID';
        }
        //  var itemsPerPage = 20;
        var store_inventaire_famille = new Ext.data.Store({
            model: 'testextjs.model.Famille',
            pageSize: itemsPerPageGrid,
            autoLoad: false,
            groupField: 'groupeby',
            remoteSort: true,
            remoteFilter: true,
//            autoSync : false,
            //remoteGroup:true,

            proxy: {
                type: 'ajax',
                url: url_services_data_inventaire_famille,
                reader: {
                    type: 'json',
                    root: 'results',
                    totalProperty: 'total'
                },
                timeout: 180000
            }

        });



        this.CellEditing = new Ext.grid.plugin.CellEditing({
            pluginId: 'inventaireEditor',
            clicksToEdit: 1,
            /* consultation d'un inventaire cloture (13/12) : aucune cellule ne s'ouvre en saisie */
            beforeEdit: function () {
                return !Me.consultation;
            },
            /* Retour du 05/12 : a la fin d'une saisie de cellule, ExtJS rend le curseur a la grille 10 ms plus tard
             * (view.focus(false, true)). Quand la saisie se termine parce qu'on a clique dans un autre champ (zone
             * geographique, recherche, filtres), la grille reprenait le curseur : le clic etait perdu, la liste se
             * refermait et il fallait recliquer. Le curseur ne revient a la grille que s'il n'est pas parti ailleurs. */
            onEditComplete: function () {
                var plugin = this;
                var vue = plugin.grid ? plugin.grid.getView() : null;
                var focusOrigine = vue ? vue.focus : null;
                var focusPropre = !!vue && vue.hasOwnProperty('focus');
                if (vue) {
                    vue.focus = function (selectText, delay) {
                        if (!delay) {
                            return focusOrigine.apply(vue, arguments);
                        }
                        Ext.defer(function () {
                            var actif = document.activeElement;
                            if (!vue.isDestroyed && (!actif || actif === document.body || (vue.el && vue.el.contains(actif)))) {
                                focusOrigine.call(vue, selectText);
                            }
                        }, 10);
                        return vue;
                    };
                }
                try {
                    return Ext.grid.plugin.CellEditing.prototype.onEditComplete.apply(plugin, arguments);
                } finally {
                    if (focusPropre) {
                        vue.focus = focusOrigine;
                    } else if (vue) {
                        delete vue.focus;
                    }
                }
            }
        });


        Ext.apply(this, {
            width: '98%',
            height: Ext.getBody().getViewSize().height,
            fieldDefaults: {
                labelAlign: 'left',
                labelWidth: 90,
                anchor: '100%',
                msgTarget: 'side'
            },
            layout: {
                type: 'vbox',
                align: 'stretch',
                padding: 5
            },
            /* defaults: {
             flex: 1
             },*/
            id: 'panelID',
            /* le corps peut defiler si l'ecran est petit : les barres de boutons
             * du bas restent quant a elles toujours visibles (dockedItems) */
            autoScroll: true,
            items: [
                {
                    xtype: 'fieldset',
                    title: 'Liste Produit(s)',
                    collapsible: true,
                    defaultType: 'textfield',
                    layout: 'anchor',
                    defaults: {
                        anchor: '100%'
                    },
                    items: [
                        {
                            columnWidth: 0.65,
                            xtype: 'grid',
                            id: 'gridpanelInventaireID',
                            dockedItems: isInventaireCloture ? [{xtype: 'toolbar', dock: 'top', items: [{xtype: 'tbtext',
                                            text: '<span class="inv-bandeau-consultation">Consultation : inventaire clôturé, aucune modification possible'
                                                    + ' (saisie, import, actualisation du stock, clôture). Les impressions restent disponibles.</span>'}]}] : [],
                            /* Memorisation des colonnes par poste (voir app.js). */
                            stateful: true,
                            stateId: 'grille-travaux-inventaire',
                            plugins: [this.CellEditing],
                            features: [{ftype: 'grouping',
                                    groupHeaderTpl: "{[values.rows[0].data.str_CODE]} :{[values.rows[0].data.groupeby]}",
                                    hideGroupedHeader: true
                                }], //appliquer le groupement
                            store: store_inventaire_famille,
                            height: Ext.getBody().getViewSize().height * 0.8,
                            
                             // AJOUT: Configuration de la vue
                            viewConfig: {
                                /* retour du 13/12 : plus de masque « En cours de chargement » sur la grille de saisie
                                 * (il recouvrait la liste a chaque recherche ou page ; les pages arrivent en 0,1 a 0,2 s) */
                                loadMask: false,
                                stripeRows: false,
                                listeners: {
                                    /* clic sur le badge de commentaire : bulle de saisie, sans ouvrir ni valider la
                                     * saisie de quantite (retour du 13/12) */
                                    beforecellclick: function (view, td, cellIndex, record) {
                                        var col = view.getGridColumns()[cellIndex];
                                        /* cahier des charges du 13/12 : bulle de MAJ rapide de la reserve */
                                        if (col && col.itemId === 'colMajReserve') {
                                            if (Me.majReserveModifiable(record)) {
                                                Me.ouvrirMajReserve(record, td);
                                                return false;
                                            }
                                            /* plan du 27/12, point 1.3 : produit sans reserve, bouton « + Réserve » */
                                            var creer = Me.reserveCreable(record) && td.querySelector('.inv-reserve-creer');
                                            if (creer) {
                                                PrestigeConfirmation.icone(creer, 'Créer la réserve ?', function () {
                                                    Me.creerReserve(record);
                                                });
                                                return false;
                                            }
                                            return true;
                                        }
                                        if (!col || col.itemId !== 'colCommentaire') {
                                            return true;
                                        }
                                        if (!Me.consultation) {
                                            Me.ouvrirCommentaire(record, td);
                                        }
                                        return false;
                                    }
                                },
                                getRowClass: function(record, rowIndex, rowParams, store) {
                                    // Cette méthode sera gérée via les événements
                                    return '';
                                }
                            },

                            // AJOUT: Listeners pour gérer le style d'édition
                            listeners: {
                                // Au début de l'édition
                                beforeedit: function(editor, context) {
                                    if (Me.consultation) {
                                        return false;
                                    }
                                    Me.retirerAlerteSeuil();
                                    var grid = Ext.getCmp('gridpanelInventaireID');
                                    // Retirer la classe de toutes les lignes
                                    var rows = grid.getView().getEl().query('.x-grid-row');
                                    rows.forEach(function(row) {
                                        Ext.fly(row).removeCls('row-editing-active');
                                    });

                                    // Ajouter la classe à la ligne en cours d'édition
                                    var row = context.row;
                                    Ext.fly(row).addCls('row-editing-active');
                                    Ext.defer(Me.marquerLigneEnCours, 1, Me);
                                },

                                // Quand l'édition est annulée
                                canceledit: function(editor, context) {
                                    Me.retirerAlerteSeuil();
                                    Ext.defer(Me.marquerLigneEnCours, 1, Me);
                                },

                                // Quand l'édition est validée
                                edit: function(editor, context) {
                                    /* retour du 05/12 : quand la saisie repart sur la meme ligne, la fin de
                                     * l'ancienne arrive apres le debut de la nouvelle et effacait la marque */
                                    Ext.defer(Me.marquerLigneEnCours, 1, Me);

                                    // Si vous voulez garder le style pendant la navigation, retirez la ligne ci-dessus
                                    // et utilisez plutôt cette approche :
                                    // Le style sera retiré automatiquement au début de la prochaine édition
                                },

                                // Nettoyer quand on quitte la grille
                                destroy: function () {
                                    /* bulle de commentaire ouverte au depart de l'ecran : retiree */
                                    Me.fermerCommentaire();
                                    var grid = Ext.getCmp('gridpanelInventaireID');
                                    // PROTECTION : Vérifier que grid existe et a un getView valide
                                    if (grid && grid.getView && grid.getView().getEl) {
                                        try {
                                            var view = grid.getView();
                                            var el = view.getEl();
                                            if (el && !el.destroyed && el.query) {
                                                var rows = el.query('.row-editing-active');
                                                rows.forEach(function (row) {
                                                    Ext.fly(row).removeCls('row-editing-active');
                                                });
                                            }
                                        } catch (e) {
                                            console.warn('Safe cleanup during destruction:', e.message);
                                        }
                                    }
                                }
                            },
                            
                            columns: window.PrestigeEtatColonnes.identifier('travinv', [{
                                    text: 'lg_INVENTAIRE_FAMILLE_ID',
                                    flex: 1,
                                    hidden: true,
                                    dataIndex: 'lg_INVENTAIRE_FAMILLE_ID',
                                    id: 'lg_INVENTAIRE_FAMILLE_ID'
                                }, {
                                    text: 'lg_INVENTAIRE_ID',
                                    flex: 1,
                                    hidden: true,
                                    dataIndex: 'lg_INVENTAIRE_ID',
                                    id: 'lg_INVENTAIRE_ID'
                                }, {
                                    text: 'lg_FAMILLE_ID',
                                    flex: 1,
                                    hidden: true,
                                    dataIndex: 'lg_FAMILLE_ID',
                                    id: 'lg_FAMILLE_ID'
                                }, {
                                    text: 'CIP',
                                    flex: 0.7,
                                    sortable: true,
                                    dataIndex: 'int_CIP'/*,
                                     editor: {
                                     xtype: 'textfield'
                                     }*/
                                }, {
                                    text: 'str_NAME',
                                    flex: 1,
                                    hidden: true,
                                    sortable: true,
                                    dataIndex: 'str_NAME'
                                }, {
                                    text: 'Designation',
                                    /* retour du 12/12 (point 1g) : designation elargie pour en montrer le plus possible,
                                     * sur une seule ligne ; un nom trop long garde « ... » et s'affiche en entier au survol. */
                                    flex: 2.6,
                                    tdCls: 'inv-cell-designation',
                                    sortable: true,
                                    renderer: function (v, m) {
                                        var t = Ext.String.htmlEncode(v == null ? '' : String(v));
                                        m.tdAttr = 'data-qtip="' + Ext.String.htmlEncode(t) + '"';
                                        return t;
                                    },
                                    dataIndex: 'str_DESCRIPTION'/*,
                                     editor: {
                                     xtype: 'textfield'
                                     }*/
                                }, {
                                    /* retour du 13/12 : commentaire facultatif de la ligne (correction a faire). Badge
                                     * discret (+ gris, plus net au survol de la ligne) ; badge bleu quand un commentaire
                                     * existe, texte au survol. Un clic ouvre la bulle de saisie sous le badge. */
                                    text: '',
                                    width: 30,
                                    sortable: false,
                                    menuDisabled: true,
                                    resizable: false,
                                    align: 'center',
                                    itemId: 'colCommentaire',
                                    tdCls: 'inv-cell-commentaire',
                                    renderer: function (v, m, record) {
                                        var c = record && record.raw ? String(record.raw.str_COMMENTAIRE || '') : '';
                                        if (c) {
                                            m.tdAttr = 'data-qtip="' + Ext.String.htmlEncode(Ext.String.htmlEncode(c)) + '"';
                                            return '<span class="inv-badge-commentaire inv-badge-commentaire-plein">&#9998;</span>';
                                        }
                                        if (Me.consultation) {
                                            return '';
                                        }
                                        m.tdAttr = 'data-qtip="Ajouter un commentaire (correction à faire)"';
                                        return '<span class="inv-badge-commentaire">+</span>';
                                    }
                                }, {
                                    text: 'Emplacement',
                                    flex: 1,
                                    sortable: true,
                                    dataIndex: 'lg_ZONE_GEO_ID'
                                }, {
                                    text: 'Famille',
                                    dataIndex: 'lg_FAMILLEARTICLE_ID',
                                    sortable: true,
                                    hidden: true,
                                    flex: 1

                                }, {
                                    text: 'Grossiste',
                                    dataIndex: 'lg_GROSSISTE_ID',
                                    sortable: true,
                                    hidden: true,
                                    flex: 1

                                }, {
                                    text: 'Prix de vente',
                                    flex: 1,
                                    sortable: true,
                                    dataIndex: 'int_PRICE',
                                    /* retour du 12/12 (point 1d) : prix de vente en rouge */
                                    tdCls: 'inv-cell-prix-vente',
                                    renderer: amountformat,
                                    align: 'right'
                                }, {
                                    text: 'Prix.Reference',
                                    flex: 1,
                                    sortable: true,
                                    dataIndex: 'int_PRICE_REF',
                                    hidden: true,
                                    renderer: amountformat,
                                    align: 'right'
                                }, {
                                    text: 'PAF',
                                    dataIndex: 'int_PAF',
                                    sortable: true,
                                    align: 'right',
                                    renderer: amountformat,
                                    flex: 1
                                },
                                {
                                    /* retour du 12/12 (point 1g) : colonne « Compté » avant la quantite comptee, rond
                                     * vert sur les lignes dont le comptage est enregistre (meme regle que le filtre
                                     * « Articles inventories »). Lue dans la reponse de la page, sans requete de plus. */
                                    text: 'Compté',
                                    dataIndex: 'bool_COMPTE',
                                    itemId: 'colDejaCompte',
                                    width: 64,
                                    align: 'center',
                                    sortable: false,
                                    menuDisabled: true,
                                    renderer: function (v, m, r) {
                                        if (r.raw && r.raw.bool_COMPTE === true) {
                                            m.tdAttr = 'data-qtip="Déjà compté"';
                                            return '<span class="inv-pastille-compte" aria-label="Déjà compté">&#10003;</span>';
                                        }
                                        return '';
                                    }
                                },
                                {
                                    // La colonne nomme la ZONE reellement inventoriee : un
                                    // inventaire de reserve porte sur le stock reserve, l'intituler
                                    // "Stock Rayon" laissait croire qu'on comptait le rayon.
                                    text: (this.getOdatasource().str_TYPE === 'reserve')
                                            ? '<span style="color:#c26500;">Stock Reserve</span>'
                                            : '<span style="color:#0b57d0;">Stock Rayon</span>',
                                    flex: 1,
                                    sortable: true,
                                    dataIndex: 'int_NUMBER_AVAILABLE',
                                    //renderer: amountformat,
                                    tdCls: 'inv-cell-big',
                                    align: 'right',
                                    // Modifier la partie navigation dans l'éditeur de "Stock Rayon"
                                    editor: {
                                        xtype: 'textfield',
                                        allowBlank: false,
                                        maskRe: /[0-9.]/,
                                        selectOnFocus: true,
                                        enableKeyEvents: true,
                                        /* meme police agrandie pendant la
                                         * saisie qu'apres validation
                                         * (inv-cell-big sur la cellule) */
                                        fieldStyle: 'font-size:16px;font-weight:800;text-align:right;',
                                        listeners: {
                                            specialKey: function (field, e, options) {
                                                var grid = Ext.getCmp('gridpanelInventaireID');
                                                var position = grid.getSelectionModel().getCurrentPosition();

                                                if (!position) return;

                                                /* Echap sur le message d'alerte : retour a la saisie, chiffre
                                                 * selectionne pour etre corrige (la saisie n'est pas abandonnee) */
                                                if (e.getKey() === e.ESC && field.alerteSeuil) {
                                                    Me.garderSaisie(field, 'cancelOnEsc');
                                                    Me.retirerAlerteSeuil();
                                                    field.selectText();
                                                    return;
                                                }

                                                // Navigation standard avec les flèches
                                                /* retour du 12/12 (point 1c) : sous Firefox, la fleche agissait aussi
                                                 * dans la cellule qui venait de s'ouvrir (curseur deplace au debut ou a
                                                 * la fin) et retirait la selection du chiffre. L'effet de la touche est
                                                 * annule et le chiffre de la nouvelle cellule est selectionne. */
                                                if (e.getKey() === e.UP || e.getKey() === e.DOWN) {
                                                    e.preventDefault();
                                                    grid.getPlugin('inventaireEditor').startEdit(Number(position.row) + (e.getKey() === e.UP ? -1 : 1), Number(position.column));
                                                    Me.selectionnerSaisie();
                                                    return;
                                                }

                                                // Gérer la validation avec ENTREE
                                                if (e.getKey() === e.ENTER) {
                                                    // --- VALIDATION DE LA SAISIE ---
                                                    var int_NUMBER = field.getValue();
                                                    if (isNaN(int_NUMBER) || String(int_NUMBER).trim() === '' || Number(int_NUMBER) < 0) {
                                                        //Ext.Msg.alert('Erreur', 'La quantité saisie est invalide.');
                                                        grid.getPlugin('inventaireEditor').startEdit(position.row, position.column);
                                                        return;
                                                    }

                                                    var ajaxUpdateAndNavigate = function () {
                                                        var record = grid.getStore().getAt(position.row);
                                                        var lg_INVENTAIRE_FAMILLE_ID = record.get("lg_INVENTAIRE_FAMILLE_ID");
                                                        var int_NUMBER_INIT = record.get("int_TAUX_MARQUE");

                                                        Ext.Ajax.request({
                                                            // Enregistrement de la saisie par le
                                                            // service REST, en remplacement du mode
                                                            // updateinventairefamille de la JSP. La
                                                            // reponse garde la meme forme.
                                                            url: '../api/v1/inventaire/ligne/quantite',
                                                            method: 'POST',
                                                            jsonData: {
                                                                lg_INVENTAIRE_FAMILLE_ID: lg_INVENTAIRE_FAMILLE_ID,
                                                                int_NUMBER: Number(int_NUMBER)
                                                            },
                                                            success: function (response) {
                                                                var object = Ext.JSON.decode(response.responseText, false);
                                                                if (object.success === 0) {
                                                                    Ext.MessageBox.alert('Erreur', object.errors);
                                                                    grid.getPlugin('inventaireEditor').startEdit(position.row, position.column);
                                                                    return;
                                                                }

                                                                /* point 1g : la ligne est desormais comptee (pastille) */
                                                                if (record.raw) {
                                                                    record.raw.bool_COMPTE = true;
                                                                }
                                                                record.set("int_QTE_SORTIE", Number(int_NUMBER) - int_NUMBER_INIT);
                                                                grid.getStore().commitChanges();
                                                                /* quantite egale au stock : rien n'a change dans la ligne, ExtJS ne la redessine
                                                                 * pas ; on la redessine pour afficher la pastille (contre-verification du 13/12) */
                                                                if (grid.getStore().indexOf(record) >= 0) {
                                                                    grid.getView().refreshNode(grid.getStore().indexOf(record));
                                                                }

                                                                var totalOnPage = grid.getStore().getCount();
                                                                var currentRowIndex = position.row;

                                                                // DÉTECTION SI RECHERCHE ACTIVE
                                                                var searchValue = Ext.getCmp('rechecher').getValue();
                                                                var isSearchActive = searchValue && searchValue.trim() !== '';

                                                                // CAS SPÉCIAL : Si recherche active et dernier produit de la page
                                                                // Modifier la partie navigation dans l'éditeur de "Stock Rayon" - section DERNIÈRE PAGE de la recherche
                                                                if (isSearchActive && currentRowIndex === totalOnPage - 1) {
                                                                    var pagingToolbar = grid.getDockedItems('toolbar[dock="bottom"]')[0];

                                                                    // Vérifier s'il y a une page suivante
                                                                    if (pagingToolbar && pagingToolbar.down('#next') && !pagingToolbar.down('#next').isDisabled()) {
                                                                        // Il y a une page suivante → on y va
                                                                        pagingToolbar.moveNext();
                                                                        // Après le chargement, on se positionne sur le premier élément
                                                                        grid.getStore().on('load', function() {
                                                                            setTimeout(function() {
                                                                                grid.getPlugin('inventaireEditor').startEdit(0, position.column);
                                                                            }, 100);
                                                                        }, this, {single: true});
                                                                    } else if (!pagingToolbar || pagingToolbar.getPageData().currentPage <= 1) {
                                                                        /* retour du 13/12 : resultats tenant sur la premiere page (produit
                                                                         * cherche puis corrige) : le curseur revient aussitot dans la
                                                                         * recherche, texte selectionne, sans recharger la grille (le
                                                                         * rechargement de la meme page faisait attendre et clignoter) */
                                                                        Me.retourRecherche();
                                                                    } else {
                                                                        // DERNIÈRE PAGE de la recherche → 
                                                                        // 1. Retour à la première page des résultats
                                                                        // 2. Focus sur la zone de recherche
                                                                        if (pagingToolbar && pagingToolbar.down('#first')) {
                                                                            pagingToolbar.moveFirst();

                                                                            // Après le retour à la première page, focus sur la recherche
                                                                            grid.getStore().on('load', function() {
                                                                                setTimeout(function() {
                                                                                    var searchField = Ext.getCmp('rechecher');
                                                                                    if (searchField) {
                                                                                        searchField.focus(false, 500); // Augmenter le délai et désactiver le scroll
                                                                                        searchField.selectText();

                                                                                        // Forcer le focus une seconde fois pour s'assurer qu'il reste
                                                                                        setTimeout(function() {
                                                                                            searchField.focus(true, 10);
                                                                                            searchField.selectText();
                                                                                        }, 50);
                                                                                    }
                                                                                }, 150); // Délai augmenté
                                                                            }, this, {single: true});
                                                                        } else {
                                                                            // Fallback si pas de pagination
                                                                            setTimeout(function() {
                                                                                var searchField = Ext.getCmp('rechecher');
                                                                                if (searchField) {
                                                                                    searchField.focus(true, 100);
                                                                                    searchField.selectText();
                                                                                }
                                                                            }, 100);
                                                                        }
                                                                    }
                                                                    return;
                                                                }

                                                                // Navigation normale (pagination sans recherche)
                                                                if (currentRowIndex === totalOnPage - 1) {
                                                                    var pagingToolbar = grid.getDockedItems('toolbar[dock="bottom"]')[0];
                                                                    if (pagingToolbar && pagingToolbar.down('#next') && !pagingToolbar.down('#next').isDisabled()) {
                                                                        pagingToolbar.moveNext();
                                                                    } else {
                                                                        pagingToolbar.moveFirst();
                                                                    }
                                                                } else {
                                                                    grid.getPlugin('inventaireEditor').startEdit(currentRowIndex + 1, position.column);
                                                                }
                                                            },
                                                            failure: function (response) {
                                                                Ext.MessageBox.alert('Erreur', 'Erreur serveur: ' + response.status);
                                                                grid.getPlugin('inventaireEditor').startEdit(position.row, position.column);
                                                            }
                                                        });
                                                    };

                                                    /* Alerte de quantite (retour du 05/12) : plus de fenetre, dont le
                                                     * bouton n'avait pas le curseur. La cellule reste en saisie et un
                                                     * message sous elle donne le seuil ; une seconde Entree, posee
                                                     * (pas un double appui reflexe), confirme ; Echap revient a la saisie. */
                                                    if (Number(int_NUMBER) > KEY_MAX_VALUE_INVENTAIRE) {
                                                        var alerte = field.alerteSeuil;
                                                        var memeAlerte = !!alerte && alerte.ligne === position.row && alerte.valeur === String(int_NUMBER);
                                                        if (!memeAlerte || Date.now() - alerte.depuis < 400) {
                                                            Me.garderSaisie(field, 'completeOnEnter');
                                                            if (!memeAlerte) {
                                                                Me.afficherAlerteSeuil(field, position.row, String(int_NUMBER));
                                                            }
                                                            return;
                                                        }
                                                    }
                                                    Me.retirerAlerteSeuil();
                                                    /* l'editeur de cellule ferme la saisie 10 ms apres l'Entree ; une
                                                     * reponse plus rapide ouvrait la ligne suivante avant, et cette
                                                     * fermeture tardive refermait la nouvelle saisie (retour du 05/12) */
                                                    Ext.defer(ajaxUpdateAndNavigate, 20);
                                                }

                                                // Navigation vers la recherche avec FLÈCHE HAUT sur le premier élément
                                                if (e.getKey() === e.UP && position.row === 0) {
                                                    var searchValue = Ext.getCmp('rechecher').getValue();
                                                    var isSearchActive = searchValue && searchValue.trim() !== '';

                                                    if (isSearchActive) {
                                                        // Vérifier si on est sur la première page
                                                        var pagingToolbar = grid.getDockedItems('toolbar[dock="bottom"]')[0];
                                                        var currentPage = pagingToolbar ? pagingToolbar.getPageData().current : 1;

                                                        if (currentPage === 1) {
                                                            e.stopEvent();
                                                            var searchField = Ext.getCmp('rechecher');
                                                            if (searchField) {
                                                                searchField.focus(true, 100);
                                                                searchField.selectText();
                                                            }
                                                            return;
                                                        } else {
                                                            // Si on n'est pas sur la première page, on y retourne
                                                            e.stopEvent();
                                                            if (pagingToolbar && pagingToolbar.down('#first')) {
                                                                pagingToolbar.moveFirst();
                                                                // Après le retour à la première page, focus sur la recherche
                                                                grid.getStore().on('load', function() {
                                                                    setTimeout(function() {
                                                                        var searchField = Ext.getCmp('rechecher');
                                                                        if (searchField) {
                                                                            searchField.focus(false, 500);
                                                                            searchField.selectText();

                                                                            // Double focus pour assurer la prise
                                                                            setTimeout(function() {
                                                                                searchField.focus(true, 10);
                                                                                searchField.selectText();
                                                                            }, 50);
                                                                        }
                                                                    }, 150);
                                                                }, this, {single: true});
                                                            }
                                                            return;
                                                        }
                                                    }
                                                }
                                            },
                                            /* le message d'alerte ne survit ni a un clic ailleurs ni a un chiffre change */
                                            blur: function () {
                                                Me.retirerAlerteSeuil();
                                            },
                                            change: function (field, valeur) {
                                                if (field.alerteSeuil && String(valeur) !== field.alerteSeuil.valeur) {
                                                    Me.retirerAlerteSeuil();
                                                }
                                            }
                                        }
                                    }
                                }, {
                                    text: 'Stock.Machine',
                                    flex: 1,
                                    sortable: true,
                                    dataIndex: 'int_TAUX_MARQUE',
                                    renderer: amountformat,
                                    tdCls: 'inv-cell-big',
                                    align: 'right'
                                }, {
                                    /* cahier des charges du 13/12 : rappel en lecture seule du stock de l'autre cote
                                     * (reserve sur un inventaire du rayon, rayon sur un inventaire de la reserve), lu
                                     * avec la page ; vide pour un produit sans reserve ; masque sans le droit du stock */
                                    text: (this.getOdatasource().str_TYPE === 'reserve') ? 'Stock rayon' : 'Stock réserve',
                                    itemId: 'colStockRappel',
                                    width: 90,
                                    sortable: false,
                                    menuDisabled: true,
                                    align: 'right',
                                    tdCls: 'inv-cell-rappel',
                                    renderer: function (v, m, r) {
                                        var n = r.raw ? r.raw.int_STOCK_RAPPEL : null;
                                        return (n === null || n === undefined) ? '' : String(n);
                                    }
                                },
                                {
                                    header: 'Ecart',
                                    dataIndex: 'int_QTE_SORTIE',
                                    flex: 1,
                                    tdCls: 'inv-cell-big',
                                    align: 'right',
                                    /* retour du 13/12 (choix B2) : ecart en bulle verte (surplus) ou rouge (manquant) sur
                                     * toutes les lignes ; la couleur de cellule d'avant disparaissait sous la bande jaune
                                     * de la ligne en saisie (et sous le fond du theme). Rien pour un ecart nul. */
                                    renderer: function (v) {
                                        var n = Number(v);
                                        if (!n) {
                                            return v === null || v === undefined ? '' : String(v);
                                        }
                                        return '<span class="inv-ecart-bulle ' + (n > 0 ? 'inv-ecart-surplus' : 'inv-ecart-manquant') + '">' + (n > 0 ? '+' : '') + n + '</span>';
                                    },

                                    sortable: true},
                                {
                                    /* cahier des charges du 13/12 : MAJ rapide de la reserve et reserve comptee de la
                                     * ligne (« MAJ : 16 / 14 · réserve comptée 11 (−3) ») ; bouton ⇅ sur un produit avec
                                     * reserve, avec le droit, hors consultation et hors inventaire de la reserve */
                                    header: 'MAJ réserve',
                                    itemId: 'colMajReserve',
                                    width: 210,
                                    sortable: false,
                                    menuDisabled: true,
                                    tdCls: 'inv-cell-maj',
                                    renderer: function (v, m, r) {
                                        return Me.rendreMajReserve(r, m);
                                    }
                                },
                                {
                                    /* plan du 09/11, point 12 : quantite vendue depuis la creation de l'inventaire,
                                       affichee seulement avec le filtre « Vendus après la création de l'inventaire » */
                                    header: 'Vendus depuis',
                                    itemId: 'colVendusDepuis',
                                    tooltip: 'Quantité vendue (ventes encaissées, non annulées) depuis la création de l\'inventaire',
                                    hidden: true,
                                    hideable: false,
                                    sortable: false,
                                    flex: 1,
                                    tdCls: 'inv-cell-big',
                                    align: 'right',
                                    renderer: function (v, m, r) {
                                        var n = r.raw ? r.raw.int_VENDU_DEPUIS : null;
                                        return (n === null || n === undefined) ? '' : n;
                                    }
                                }
                            ]),
                            tbar: [
                                {
                                    xtype: 'combobox',
                                    name: 'str_TYPE',
                                    margins: '0 0 0 10',
                                    fieldLabel: 'Filtre:',
                                    id: 'str_TYPE',
                                    /* bordure violette du filtre article */
                                    cls: 'filtre-article-violet',
                                    store: store_type,
                                    valueField: 'str_TYPE',
                                    displayField: 'str_desc',
                                    typeAhead: true,
                                    queryMode: 'local',
                                    emptyText: 'Filtre article...',
                                    listeners: {
                                        select: function (cmp) {
                                            var value = cmp.getValue();

                                            var rechecher = Ext.getCmp('rechecher').getValue();
                                            var lg_GROSSISTE_ID = "";
                                            var lg_FAMILLEARTICLE_ID = "";
                                            var lg_ZONE_GEO_ID = "", lg_USER_ID = "";

                                            if (Ext.getCmp('lg_GROSSISTE_ID').getValue() !== null) {
                                                lg_GROSSISTE_ID = Ext.getCmp('lg_GROSSISTE_ID').getValue();
                                            }
                                            if (Ext.getCmp('lg_FAMILLEARTICLE_ID').getValue() !== null) {
                                                lg_FAMILLEARTICLE_ID = Ext.getCmp('lg_FAMILLEARTICLE_ID').getValue();
                                            }
                                            if (Ext.getCmp('lg_ZONE_GEO_ID').zoneChoisie() !== null) {
                                                lg_ZONE_GEO_ID = Ext.getCmp('lg_ZONE_GEO_ID').zoneChoisie();
                                            }
                                            if (Ext.getCmp('lg_USER_ID').getValue() !== null) {
                                                lg_USER_ID = Ext.getCmp('lg_USER_ID').getValue();
                                            }

                                            var OGridStore = Ext.getCmp('gridpanelInventaireID').getStore();

                                            var colVendus = Ext.getCmp('gridpanelInventaireID').down('#colVendusDepuis');
                                            if (colVendus) {
                                                colVendus.setVisible(value === 'VENDUS_APRES');
                                            }
                                            OGridStore.getProxy().url = url_services_data_inventaire_famille + "&str_TYPE=" + value + "&search_value=" + rechecher + "&lg_FAMILLEARTICLE_ID=" + lg_FAMILLEARTICLE_ID + "&lg_ZONE_GEO_ID=" + lg_ZONE_GEO_ID + "&lg_GROSSISTE_ID=" + lg_GROSSISTE_ID + "&lg_USER_ID=" + lg_USER_ID;

                                            /* plan du 19/11, point 4 : une seule requete (load() puis loadPage(1) en envoyaient deux) */
                                            OGridStore.loadPage(1);
//                                           
                                        }
                                    }
                                }, '-', {
                                    xtype: 'combobox',
                                    name: 'lg_FAMILLEARTICLE_ID',
                                    margins: '0 0 0 10',
                                    id: 'lg_FAMILLEARTICLE_ID',
                                    store: store_famillearticle,
                                    valueField: 'lg_FAMILLEARTICLE_ID',
                                    displayField: 'str_LIBELLE',
                                    pageSize: itemsPerPage, //ajout la barre de pagination
                                    typeAhead: true,
                                    queryMode: 'remote',
                                    flex: 1,
                                    emptyText: 'Selectionner famille article...',
                                    listeners: {
                                        select: function (cmp) {
                                            var value = cmp.getValue();

                                            var rechecher = Ext.getCmp('rechecher').getValue();
                                            var str_TYPE = Ext.getCmp('str_TYPE').getValue();

                                            var lg_GROSSISTE_ID = "";
                                            var lg_ZONE_GEO_ID = "", lg_USER_ID = "";

                                            if (Ext.getCmp('lg_GROSSISTE_ID').getValue() !== null) {
                                                lg_GROSSISTE_ID = Ext.getCmp('lg_GROSSISTE_ID').getValue();
                                            }

                                            if (Ext.getCmp('lg_ZONE_GEO_ID').zoneChoisie() !== null) {
                                                lg_ZONE_GEO_ID = Ext.getCmp('lg_ZONE_GEO_ID').zoneChoisie();
                                            }
                                            if (Ext.getCmp('lg_USER_ID').getValue() !== null) {
                                                lg_USER_ID = Ext.getCmp('lg_USER_ID').getValue();
                                            }
                                            var OGridStore = Ext.getCmp('gridpanelInventaireID').getStore();
                                            OGridStore.getProxy().url = url_services_data_inventaire_famille + "&str_TYPE=" + str_TYPE + "&search_value=" + rechecher + "&lg_FAMILLEARTICLE_ID=" + value + "&lg_ZONE_GEO_ID=" + lg_ZONE_GEO_ID + "&lg_GROSSISTE_ID=" + lg_GROSSISTE_ID + "&lg_USER_ID=" + lg_USER_ID;
                                            /* plan du 19/11, point 4 : une seule requete (load() puis loadPage(1) en envoyaient deux) */
                                            OGridStore.loadPage(1);
                                        }
                                    }
                                }, '-', {
                                    xtype: 'combobox',
                                    name: 'lg_ZONE_GEO_ID',
                                    margins: '0 0 0 10',
                                    id: 'lg_ZONE_GEO_ID',
                                    store: store_zonegeo,
                                    /* recherche a partir de 2 lettres (retour du 12/12) ; en dessous, la liste se referme
                                     * (doRawQuery) au lieu de garder les emplacements du texte d'avant (point 1h). */
                                    minChars: 2,
                                    /* champ emplacement mis en evidence en
                                     * permanence (independant du focus) */
                                    fieldCls: 'x-form-field inv-field-emplacement',
//                                    autoSelect: true,
                                    selectOnFocus: true,
                                    valueField: 'lg_ZONE_GEO_ID',
                                    displayField: 'str_LIBELLEE',
                                    /* retour du 12/12 (point 1h) : typeAhead completait le champ avec le premier
                                     * emplacement trouve ; il fallait la touche Suppr pour que la liste se mette a
                                     * jour. Meme correction que la recherche d'article de la vente, de la commande et
                                     * de l'etiquetage : le champ garde le texte tape, le premier emplacement est
                                     * seulement surligne, chaque frappe relance la recherche. */
                                    typeAhead: false,
                                    autoSelect: true,
                                    queryCaching: false,
                                    queryMode: 'remote',
                                    pageSize: itemsPerPage, //ajout la barre de pagination
                                    flex: 1,
                                    emptyText: 'Sélectionner zone geographique... (F3)',
                                    /* retour du 12/12 (point 1a) : le relachement d'une touche de fonction (F3 qui
                                     * place le curseur ici) relancait une recherche sur le texte du champ : la liste
                                     * complete se vidait pour ne garder que l'emplacement en cours. */
                                    onKeyUp: function (e) {
                                        var k = e.getKey();
                                        if (k >= e.F1 && k <= e.F12) {
                                            return;
                                        }
                                        return Ext.form.field.ComboBox.prototype.onKeyUp.apply(this, arguments);
                                    },
                                    /* retour du 12/12 (point 1h) : texte efface sous 2 lettres : la liste se referme
                                     * au lieu de garder les emplacements du texte d'avant. */
                                    doRawQuery: function () {
                                        if ((this.getRawValue() || '').length < this.minChars) {
                                            this.collapse();
                                            return;
                                        }
                                        return Ext.form.field.ComboBox.prototype.doRawQuery.apply(this, arguments);
                                    },
                                    /* Retour du 05/12 : un clic sur la ligne deja surlignee de la liste (celle que la
                                     * frappe propose, ou celle de la valeur d'avant) refermait la liste sans prendre la
                                     * valeur ni relire la grille : il fallait recliquer. Le clic prend toujours la ligne
                                     * cliquee ; appliquerZone ne relit la grille qu'une fois par emplacement choisi. */
                                    onItemClick: function (picker, record) {
                                        var selection = picker.getSelectionModel().getSelection();
                                        /* ligne deja selectionnee dans la liste : ExtJS ne declenche pas « select » */
                                        var dejaSelectionnee = !!record && selection.length > 0
                                                && selection[0].get(this.valueField) === record.get(this.valueField);
                                        Ext.form.field.ComboBox.prototype.onItemClick.apply(this, arguments);
                                        if (dejaSelectionnee) {
                                            if (this.getValue() !== record.get(this.valueField)) {
                                                this.setValue(record);
                                            }
                                            this.collapse();
                                            this.appliquerZone();
                                        }
                                    },
                                    zoneAppliquee: null,
                                    /* emplacement a utiliser par la grille et les impressions : la valeur choisie
                                     * dans la liste ; un texte tape sans choisir garde l'emplacement deja applique
                                     * (avant, l'impression recevait ce texte comme emplacement : ecran != PDF) */
                                    zoneChoisie: function () {
                                        /* retour du 13/12 : champ vide = tous les emplacements (un emplacement choisi
                                         * puis efface restait applique a la recherche) */
                                        if ((this.getRawValue() || '').trim() === '') {
                                            return null;
                                        }
                                        var v = this.getValue();
                                        if (v !== null && v !== undefined && v !== '' && (v === this.zoneAppliquee || this.findRecordByValue(v))) {
                                            return v;
                                        }
                                        return this.zoneAppliquee;
                                    },
                                    /* appui sur une ligne de la liste : la recherche en attente (lettre tapee juste
                                     * avant) ne recharge pas la liste sous la souris, sinon le clic etait perdu */
                                    listConfig: {
                                        /* retour du 12/12 (point 1b) : ligne surlignee lisible (voir inv-liste-emplacement) */
                                        cls: 'inv-liste-emplacement',
                                        listeners: {
                                            itemmousedown: function () {
                                                var c = Ext.getCmp('lg_ZONE_GEO_ID');
                                                if (c && c.doQueryTask) {
                                                    c.doQueryTask.cancel();
                                                }
                                            }
                                        }
                                    },
                                    appliquerZone: function () {
                                        /* une recherche encore en attente (frappe juste avant le clic) ne doit pas
                                         * rouvrir la liste ni reecrire le champ apres le choix */
                                        if (this.doQueryTask) {
                                            this.doQueryTask.cancel();
                                        }
                                        var value = this.getValue();
                                        var grille = Ext.getCmp('gridpanelInventaireID');
                                        var url = grille ? String(grille.getStore().getProxy().url || '') : '';
                                        /* deja appliquee : meme valeur et grille deja filtree sur elle */
                                        if (value === this.zoneAppliquee && url.indexOf('&lg_ZONE_GEO_ID=' + value + '&') >= 0) {
                                            return;
                                        }
                                        this.zoneAppliquee = value;
                                        this.fireEvent('zonechoisie', this);
                                    },
                                    listeners: {
                                        select: function (cmp) {
                                            cmp.appliquerZone();
                                        },
                                        /* retour du 13/12 : champ quitte vide alors qu'un emplacement etait applique :
                                         * la grille revient a tous les emplacements */
                                        blur: function (cmp) {
                                            if ((cmp.getRawValue() || '').trim() === '' && cmp.zoneAppliquee) {
                                                if (cmp.doQueryTask) {
                                                    cmp.doQueryTask.cancel();
                                                }
                                                cmp.clearValue();
                                                cmp.zoneAppliquee = null;
                                                /* le curseur part dans un autre champ (recherche...) : ce rechargement
                                                 * n'ouvre pas la saisie de la premiere ligne, qui le reprendrait */
                                                Me.sansSaisieAuChargement = true;
                                                cmp.fireEvent('zonechoisie', cmp);
                                            }
                                        },
                                        zonechoisie: function (cmp) {
                                            var value = cmp.zoneChoisie() || '';

                                            var rechecher = Ext.getCmp('rechecher').getValue();
                                            var str_TYPE = Ext.getCmp('str_TYPE').getValue();

                                            var lg_GROSSISTE_ID = "";
                                            var lg_FAMILLEARTICLE_ID = "", lg_USER_ID = "";

                                            if (Ext.getCmp('lg_GROSSISTE_ID').getValue() !== null) {
                                                lg_GROSSISTE_ID = Ext.getCmp('lg_GROSSISTE_ID').getValue();
                                            }
                                            if (Ext.getCmp('lg_FAMILLEARTICLE_ID').getValue() !== null) {
                                                lg_FAMILLEARTICLE_ID = Ext.getCmp('lg_FAMILLEARTICLE_ID').getValue();
                                            }
                                            if (Ext.getCmp('lg_USER_ID').getValue() !== null) {
                                                lg_USER_ID = Ext.getCmp('lg_USER_ID').getValue();
                                            }
                                            var OGridStore = Ext.getCmp('gridpanelInventaireID').getStore();
                                            OGridStore.getProxy().url = url_services_data_inventaire_famille + "&str_TYPE=" + str_TYPE + "&search_value=" + rechecher + "&lg_FAMILLEARTICLE_ID=" + lg_FAMILLEARTICLE_ID + "&lg_ZONE_GEO_ID=" + value + "&lg_GROSSISTE_ID=" + lg_GROSSISTE_ID + "&lg_USER_ID=" + lg_USER_ID;
                                            /* plan du 19/11, point 4 : une seule requete (load() puis loadPage(1) en envoyaient deux) */
                                            OGridStore.loadPage(1);
                                        }
                                    }
                                }, '-', {
                                    xtype: 'combobox',
                                    name: 'lg_GROSSISTE_ID',
                                    margins: '0 0 0 10',
//                                    hidden: true,
                                    id: 'lg_GROSSISTE_ID',
                                    store: store_grossiste,
                                    valueField: 'lg_GROSSISTE_ID',
                                    displayField: 'str_LIBELLE',
                                    pageSize: itemsPerPage, //ajout la barre de pagination
                                    typeAhead: true,
                                    queryMode: 'remote',
                                    flex: 1,
                                    emptyText: 'Sélectionner grossiste...',
                                    listeners: {
                                        select: function (cmp) {
                                            var value = cmp.getValue();

                                            var rechecher = Ext.getCmp('rechecher').getValue();
                                            var str_TYPE = Ext.getCmp('str_TYPE').getValue();

                                            var lg_FAMILLEARTICLE_ID = "";
                                            var lg_ZONE_GEO_ID = "", lg_USER_ID = "";

                                            if (Ext.getCmp('lg_FAMILLEARTICLE_ID').getValue() !== null) {
                                                lg_FAMILLEARTICLE_ID = Ext.getCmp('lg_FAMILLEARTICLE_ID').getValue();
                                            }
                                            if (Ext.getCmp('lg_ZONE_GEO_ID').zoneChoisie() !== null) {
                                                lg_ZONE_GEO_ID = Ext.getCmp('lg_ZONE_GEO_ID').zoneChoisie();
                                            }
                                            if (Ext.getCmp('lg_USER_ID').getValue() !== null) {
                                                lg_USER_ID = Ext.getCmp('lg_USER_ID').getValue();
                                            }
                                            var OGridStore = Ext.getCmp('gridpanelInventaireID').getStore();
                                            OGridStore.getProxy().url = url_services_data_inventaire_famille + "&str_TYPE=" + str_TYPE + "&search_value=" + rechecher + "&lg_FAMILLEARTICLE_ID=" + lg_FAMILLEARTICLE_ID + "&lg_ZONE_GEO_ID=" + lg_ZONE_GEO_ID + "&lg_GROSSISTE_ID=" + value + "&lg_USER_ID=" + lg_USER_ID;
                                            /* plan du 19/11, point 4 : une seule requete (load() puis loadPage(1) en envoyaient deux) */
                                            OGridStore.loadPage(1);
                                        }
                                    }
                                }, '-',
                                {
                                    xtype: 'combobox',
                                    name: 'lg_USER_ID',
                                    margins: '0 0 0 10',
//                                    hidden: true,
                                    id: 'lg_USER_ID',
                                    store: store_utilisateur,
                                    valueField: 'lg_USER_ID',
                                    displayField: 'str_FIRST_LAST_NAME',
                                    pageSize: itemsPerPage, //ajout la barre de pagination
                                    typeAhead: true,
                                    queryMode: 'remote',
                                    flex: 1,
                                    emptyText: 'Choisir un utilisateur...',
                                    listeners: {
                                        select: function (cmp) {
                                            var value = cmp.getValue();

                                            var rechecher = Ext.getCmp('rechecher').getValue();
                                            var str_TYPE = Ext.getCmp('str_TYPE').getValue();

                                            var lg_FAMILLEARTICLE_ID = "";
                                            var lg_ZONE_GEO_ID = "", lg_GROSSISTE_ID = "";

                                            if (Ext.getCmp('lg_FAMILLEARTICLE_ID').getValue() !== null) {
                                                lg_FAMILLEARTICLE_ID = Ext.getCmp('lg_FAMILLEARTICLE_ID').getValue();
                                            }
                                            if (Ext.getCmp('lg_ZONE_GEO_ID').zoneChoisie() !== null) {
                                                lg_ZONE_GEO_ID = Ext.getCmp('lg_ZONE_GEO_ID').zoneChoisie();
                                            }
                                            if (Ext.getCmp('lg_GROSSISTE_ID').getValue() !== null) {
                                                lg_GROSSISTE_ID = Ext.getCmp('lg_GROSSISTE_ID').getValue();
                                            }
                                            var OGridStore = Ext.getCmp('gridpanelInventaireID').getStore();
                                            OGridStore.getProxy().url = url_services_data_inventaire_famille + "&str_TYPE=" + str_TYPE + "&search_value=" + rechecher + "&lg_FAMILLEARTICLE_ID=" + lg_FAMILLEARTICLE_ID + "&lg_ZONE_GEO_ID=" + lg_ZONE_GEO_ID + "&lg_GROSSISTE_ID=" + lg_GROSSISTE_ID + "&lg_USER_ID=" + value;
                                            /* plan du 19/11, point 4 : une seule requete (load() puis loadPage(1) en envoyaient deux) */
                                            OGridStore.loadPage(1);
                                        }
                                    }
                                }, '-', 
                                {
                                    xtype: 'textfield',
                                    id: 'rechecher',
                                    name: 'rechecher',
                                    selectOnFocus: true,
                                    emptyText: 'Recherche article (F2)',
                                    listeners: {
                                        render: function (cmp) {
                                            cmp.getEl().on('keypress', function (e) {
                                                if (e.getKey() === e.ENTER) {
                                                    var searchValue = cmp.getValue();
                                                    Me.onfiltercheck(searchValue);
                                                }
                                            });
                                        },
                                        // Navigation avec FLÈCHE BAS depuis la recherche
                                        specialkey: function (field, e) {
                                            if (e.getKey() === e.DOWN) {
                                                e.stopEvent();
                                                var grid = Ext.getCmp('gridpanelInventaireID');
                                                if (grid.getStore().getCount() > 0) {
                                                    grid.getPlugin('inventaireEditor').startEdit(0, Me.getStockRayonColIndex(grid));
                                                }
                                            }
                                        }
                                    }
                                }
                            ],
                            bbar: {
                                xtype: 'pagingtoolbar',
                                pageSize: itemsPerPageGrid,
                                store: store_inventaire_famille,
                                displayInfo: true,
                                plugins: new Ext.ux.ProgressBarPager(),
                                prependButtons: true,
                                items: [{
                                        /* bouton a bascule (le rendu des cases a cocher n'est pas
                                         * fiable dans cette barre) : si actif, le stock machine
                                         * apparait a l'impression de la fiche ET de la liste des
                                         * ecarts, comme le privilege 'Affiche colonne stock
                                         * machine lors de l'inventaire' */
                                        xtype: 'button',
                                        id: 'chk_show_stock_print',
                                        enableToggle: true,
                                        pressed: false,
                                        icon: 'resources/images/icons/fam/cross.gif',
                                        text: '<span style="color:#0000CC;font-weight:bold;">Afficher stock PDF: NON</span>',
                                        toggleHandler: function (btn, pressed) {
                                            btn.setIcon(pressed ? 'resources/images/icons/fam/accept.png'
                                                    : 'resources/images/icons/fam/cross.gif');
                                            btn.setText('<span style="color:#0000CC;font-weight:bold;">Afficher stock : '
                                                    + (pressed ? 'OUI' : 'NON') + '</span>');
                                        },
                                        /* meme API que la case a cocher pour l'impression et
                                         * l'initialisation selon le privilege */
                                        getValue: function () {
                                            return this.pressed === true;
                                        },
                                        setValue: function (val) {
                                            this.toggle(val === true);
                                            return this;
                                        }
                                    }, {
                                        /* plan du 21/11, point 12 : stock reserve sur la liste des ecarts, lu au
                                         * moment de l'impression (edition servie par l'API REST) */
                                        xtype: 'button',
                                        id: 'chk_show_reserve_print',
                                        enableToggle: true,
                                        pressed: false,
                                        icon: 'resources/images/icons/fam/cross.gif',
                                        text: '<span style="color:#0000CC;font-weight:bold;">Afficher réserve : NON</span>',
                                        tooltip: 'Ajoute la colonne « Stock réserve » à la liste des écarts : le stock en réserve '
                                                + 'au moment de l\'impression.',
                                        toggleHandler: function (btn, pressed) {
                                            btn.setIcon(pressed ? 'resources/images/icons/fam/accept.png'
                                                    : 'resources/images/icons/fam/cross.gif');
                                            btn.setText('<span style="color:#0000CC;font-weight:bold;">Afficher réserve : '
                                                    + (pressed ? 'OUI' : 'NON') + '</span>');
                                        },
                                        getValue: function () {
                                            return this.pressed === true;
                                        }
                                    }, '-'],
                                listeners: {
                                    /* 'Cloturer l'inventaire' est place DANS la barre de
                                     * pagination, juste apres le bouton d'actualisation : il
                                     * reste ainsi visible sans occuper une ligne a lui seul.
                                     * L'insertion se fait apres rendu, car les boutons de
                                     * pagination n'existent pas avant. */
                                    afterrender: function (tb) {
                                        var refresh = tb.child('#refresh');
                                        var position = refresh ? tb.items.indexOf(refresh) + 1 : tb.items.getCount();
                                        tb.insert(position, [
                                            {xtype: 'tbseparator'},
                                            {
                                                /* soumise au privilege P_CLOTURER_INVENTAIRE
                                                 * (masquee sinon), avec confirmation et controle
                                                 * cote serveur */
                                                text: 'Cloturer l\'inventaire',
                                                id: 'btn_loturer',
                                                cls: 'btn-cloturer',
                                                hidden: true,
                                                scope: Me,
                                                handler: Me.onbtncloturer
                                            }
                                        ]);
                                        /* Le controle du privilege a pu repondre avant ce
                                         * rendu : on rattrape ici le cas echeant. */
                                        if (Me.clotureAutorisee) {
                                            var btn = Ext.getCmp('btn_loturer');
                                            if (btn) {
                                                btn.setVisible(true);
                                            }
                                        }
                                    },

                                    change: function (item, layout) {
                                        if (Me.sansSaisieAuChargement) {
                                            Me.sansSaisieAuChargement = false;
                                            return false;
                                        }
                                        var gridInv = Ext.getCmp('gridpanelInventaireID');
                                        var colStockRayon = Me.getStockRayonColIndex(gridInv);
                                        gridInv.getPlugin('inventaireEditor').startEditByPosition({row: Number(currentrowindex), column: colStockRayon});
                                        gridInv.getPlugin('inventaireEditor').startEdit(currentrowindex, colStockRayon);
                                        return false;
                                    }

                                }
                            }, selModel: {
                                selType: 'cellmodel'
                            }

                        }]
                },
                /* barres de boutons dans le flux, juste sous la grille (pas de
                 * vide) ; le panneau defile (autoScroll) donc la ligne
                 * "Cloturer" reste toujours atteignable sur petit ecran */
                {
                    xtype: 'toolbar',
                    ui: 'footer',
                    dock: 'bottom',
                    border: '0',
                    items: [
                        {
                            text: 'Retour',
                            id: 'btn_back',
                            iconCls: 'icon-clear-group',
                            scope: this,
                            handler: this.onbtnback
                        },
                        {
                            text: 'Actualiser le stock',
                            id: 'btn_actualise',
                            hidden: isInventaireCloture,
                            icon: 'resources/images/icons/fam/cog_edit.png',
                            scope: this,
                            handler: this.onbtnActualiserStock
                        },
                        {
                            text: 'Check emplacement',
                            id: 'btn_check_emplacement',
                            raccourci: 'F6',
                            listeners: {afterrender: function (b) { window.PrestigeRaccourci.poser(b); }},
                            icon: 'resources/images/icons/fam/coches.png',
                            tooltip: 'Statut du comptage par emplacement : Non fait / En cours / Terminé',
                            scope: this,
                            handler: this.onbtnCheckEmplacement
                        }, {
                            text: 'Imprimer la liste d\'inventaire',
                            id: 'btn_devis',
                            iconCls: 'icon-clear-group',
                            scope: this,
                            /* impressions disponibles aussi en consultation (13/12) */
                            handler: this.onbtnprint
                        }, {
                            text: 'Imprimer liste des &eacute;carts',
                            id: 'btn_print_ecart',
                            raccourci: 'F4',
                            listeners: {afterrender: function (b) { window.PrestigeRaccourci.poser(b); }},
                            cls: 'btn-orange',
                            iconCls: 'icon-clear-group',
                            scope: this,
                            /* impressions disponibles aussi en consultation (13/12) */
                            handler: this.onbtnprintecart
                        }, {
                            text: 'Imprimer liste des articles alerte',
                            id: 'btn_print_alerte',
                            iconCls: 'icon-clear-group',
                            scope: this,
                            hidden: true,
                            handler: this.onbtnprintalert
                        }, {
                            text: 'Imprimer filtre courant',
                            id: 'btn_print_filtre',
                            cls: 'btn-bleu-nuit',
                            icon: 'resources/images/icons/fam/printer.png',
                            tooltip: 'Impression PDF de toutes les lignes du filtre courant (touchés, non touchés, écarts...)',
                            scope: this,
                            /* impressions disponibles aussi en consultation (13/12) */
                            handler: this.onbtnprintfiltre
                        }, {
                            /* plan du 27/12, point 1.3 : l'impression existait, seulement avec le filtre « commentés » */
                            text: 'Imprimer les commentaires',
                            id: 'btn_print_commentaires',
                            icon: 'resources/images/icons/fam/printer.png',
                            tooltip: 'PDF des lignes commentées (avec les autres filtres de l\'écran)',
                            scope: this,
                            handler: function () {
                                var p = Me.getCurrentFilterParams();
                                p.str_TYPE = 'COMMENTE';
                                window.open('../api/v1/inventaire/commentaires/pdf?' + Ext.Object.toQueryString(p));
                            }
                        }, {
                            /* cahier des charges du 13/12 : rapport des MAJ rapides de la reserve de l'inventaire */
                            text: 'Imprimer les MAJ réserve',
                            id: 'btn_print_maj_reserve',
                            hidden: true,
                            icon: 'resources/images/icons/fam/printer.png',
                            tooltip: 'MAJ rapides de la réserve et réserves comptées saisies dans cet inventaire',
                            scope: this,
                            handler: function () {
                                window.open('../api/v1/inventaire/maj-reserve/pdf?' + Ext.Object.toQueryString({
                                    lg_INVENTAIRE_ID: this.getOdatasource().lg_INVENTAIRE_ID}));
                            }
                        },
                        {
                            text: 'Importer csv',
                            id: 'btn_importer_csv',
                            hidden: isInventaireCloture,

                            iconCls: 'icon-clear-group',
                            scope: this,
                            handler: function () {
                                var win = new Ext.window.Window({
                                    autoShow: false,
                                    title: 'Importation de lignes inventaire',
                                    width: 500,
                                    height: 215,
                                    layout: 'fit',
                                    plain: true,
                                    items: {
                                        xtype: 'form',
                                        bodyPadding: 10,
                                        defaults: {
                                            anchor: '100%'
                                        },
                                        items: [{
                                                xtype: 'fieldset',
                                                bodyPadding: 10,
                                                defaultType: 'filefield',
                                                defaults: {
                                                    anchor: '100%'
                                                },
                                                items: [
                                                    {
                                                        xtype: 'filefield',
                                                        fieldLabel: 'Fichier csv,xls',
                                                        emptyText: 'Fichier csv,xls ',
                                                        name: 'str_FILE',
                                                        allowBlank: false,
                                                        buttonText: 'Choisir un fichier ',
                                                        width: 400
                                                    },
                                                    {
                                                        /* Choix du mode d'application des quantites du fichier.
                                                         * L'addition reste le comportement par defaut, identique a
                                                         * celui de l'import avant cette option. */
                                                        xtype: 'radiogroup',
                                                        itemId: 'grp_mode_import',
                                                        fieldLabel: 'Quantit&eacute;s',
                                                        columns: 1,
                                                        vertical: true,
                                                        items: [
                                                            {
                                                                boxLabel: 'Additionner aux quantit&eacute;s saisies',
                                                                name: 'mode_import',
                                                                inputValue: 'ADDITION',
                                                                checked: true
                                                            },
                                                            {
                                                                boxLabel: '&Eacute;craser les quantit&eacute;s saisies',
                                                                name: 'mode_import',
                                                                inputValue: 'ECRASEMENT'
                                                            }
                                                        ]
                                                    }
                                                ]
                                            }]
                                    }
                                    ,
                                    buttons: [{
                                            text: 'Enregistrer',
                                            handler: this.onbtnImporter
                                        }, {
                                            text: 'Annuler',
                                            handler: function () {
                                                win.close();
                                            }
                                        }]
                                });
                                win.show();
                            }
                        },

                        {
                            text: 'Exporter &eacute;carts (CSV)',
                            id: 'btn_export_ecart',
                            icon: 'resources/images/icons/fam/csv.png',
                            tooltip: 'Export CSV des seuls écarts au format cip;quantité (écart signé : négatif = manque, positif = surplus)',
                            scope: this,
                            handler: this.onbtnexportEcart
                        },
                        {
                            text: 'Exporter excel',
                            id: 'btn_export_txt',
                            iconCls: 'icon-clear-group',
                            scope: this,
                            hidden: true,
                            handler: this.onbtnexportExcel
                        }, {
                            text: 'Exporter CSV',
                            id: 'btn_export_cvs',
                            iconCls: 'icon-clear-group',
                            scope: this,
                            hidden: true,
                            handler: this.onbtnexportCsv
                        }
                    ]
                }]
        });
        this.callParent();
        this.poserStyles();
        this.loadData();
        this.loadCloturePrivilege();
        this.chargerDroitMajReserve();
        this.on('afterlayout', this.loadStore, this, {
            delay: 1,
            single: true
        });



        /* plan avoir du 08/11, point 8 : la fiche s'ouvre sous le titre « Ouvrir l'inventaire » ; l'ancien libelle
           reste reconnu (appels plus anciens, tests) et s'affiche desormais lui aussi « Ouvrir l'inventaire ». */
        if (my_view_title === "Ouvrir l'inventaire" || my_view_title === "Modification de la fiche d'inventaire") {

            this.title = "Ouvrir l'inventaire ::  " + this.getOdatasource().str_NAME;
            ref = this.getOdatasource().lg_INVENTAIRE_ID;
        }



    },
    loadStore: function () {
        Ext.getCmp('gridpanelInventaireID').getStore().load({
            callback: this.onStoreLoad
        });

    },
    onStoreLoad: function () {

        var grid = Ext.getCmp('gridpanelInventaireID');

        if (grid.getStore().getCount() > 0) {
            var firstRec = grid.getStore().getAt(0);
            if (firstRec.get('is_AUTHORIZE_STOCK') == false) { // cacher le champ stock machine
                var colStockMachine = Me.findColumnByName(grid, 'int_TAUX_MARQUE');
                if (colStockMachine) {
                    colStockMachine.setVisible(false);
                }
                var colRappel = grid.down('#colStockRappel');
                if (colRappel) {
                    colRappel.setVisible(false);
                }
            }
            /* etat initial de la case 'Afficher stock' aligne sur le
             * privilege ; l'utilisateur peut ensuite la modifier */
            var chkShowStock = Ext.getCmp('chk_show_stock_print');
            if (chkShowStock && !chkShowStock.inventaireInitDone) {
                chkShowStock.setValue(firstRec.get('is_AUTHORIZE_STOCK') === true);
                chkShowStock.inventaireInitDone = true;
            }
        }


    },
    /* controle UNIQUE du privilege de cloture a l'ouverture de l'ecran : le
     * bouton reste masque par defaut et n'est affiche que si l'utilisateur a
     * le droit. Hors du chargement pagine pour ne rien relancer par page. */
    loadCloturePrivilege: function () {
        Ext.Ajax.request({
            url: '../webservices/stockmanagement/inventaire/ws_check_cloture_privilege.jsp',
            success: function (response) {
                var o = Ext.JSON.decode(response.responseText, true);
                /* Le bouton vit maintenant dans la barre de pagination et n'est donc cree
                 * qu'au rendu de celle-ci. La reponse peut arriver avant : on memorise le
                 * droit, et la barre l'applique elle-meme si le bouton n'existe pas encore. */
                Me.clotureAutorisee = !!(o && o.authorize === true);
                var btnCloturer = Ext.getCmp('btn_loturer');
                if (Me.consultation) {
                    Me.clotureAutorisee = false;
                }
                if (btnCloturer && Me.clotureAutorisee) {
                    btnCloturer.setVisible(true);
                }
            }
        });
    },
    onbtnback: function () {
        var xtype = "";
        xtype = "inventaire";
        testextjs.app.getController('App').onLoadNewComponentWithDataSource(xtype, "", "", "");
    },
    loadData: function () {
        KEY_MAX_VALUE_INVENTAIRE = "KEY_MAX_VALUE_INVENTAIRE";
        Ext.Ajax.request({
            url: url_services_data_parameter,
            params: {
                str_KEY: KEY_MAX_VALUE_INVENTAIRE
            },
            success: function (response)
            {

                var object = Ext.JSON.decode(response.responseText, false);

                if (object.success !== "0") {
                    KEY_MAX_VALUE_INVENTAIRE = parseInt(object.str_VALUE);

                }

            },
            failure: function (response)
            {
                var object = Ext.JSON.decode(response.responseText, false);
                console.log("Bug " + response.responseText);
            }
        });
    },
    onfiltercheck: function (valeur) {
        var str_TYPE = Ext.getCmp('str_TYPE').getValue();
        var lg_GROSSISTE_ID = "";
        var lg_FAMILLEARTICLE_ID = "";
        var lg_ZONE_GEO_ID = "", lg_USER_ID = "";

        if (Ext.getCmp('lg_GROSSISTE_ID').getValue() !== null) {
            lg_GROSSISTE_ID = Ext.getCmp('lg_GROSSISTE_ID').getValue();
        }
        if (Ext.getCmp('lg_FAMILLEARTICLE_ID').getValue() !== null) {
            lg_FAMILLEARTICLE_ID = Ext.getCmp('lg_FAMILLEARTICLE_ID').getValue();
        }
        if (Ext.getCmp('lg_ZONE_GEO_ID').zoneChoisie() !== null) {
            lg_ZONE_GEO_ID = Ext.getCmp('lg_ZONE_GEO_ID').zoneChoisie();
        }
        if (Ext.getCmp('lg_USER_ID').getValue() !== null) {
            lg_USER_ID = Ext.getCmp('lg_USER_ID').getValue();
        }

        var OGrid = Ext.getCmp('gridpanelInventaireID');
        var searchField = Ext.getCmp('rechecher');

        OGrid.getStore().getProxy().url = url_services_data_inventaire_famille + "&str_TYPE=" + str_TYPE + "&search_value=" + valeur + "&lg_FAMILLEARTICLE_ID=" + lg_FAMILLEARTICLE_ID + "&lg_ZONE_GEO_ID=" + lg_ZONE_GEO_ID + "&lg_GROSSISTE_ID=" + lg_GROSSISTE_ID + "&lg_USER_ID=" + lg_USER_ID;

        OGrid.getStore().load({
            callback: function (records, operation, success) {
                // COURT DÉLAI pour laisser le temps au store de se mettre à jour
                setTimeout(function () {
                    if (records.length === 0) {
                        // FORCER le focus et la sélection avec plusieurs tentatives
                        if (searchField) {
                            // 1ère tentative
                            searchField.focus(false, 10);
                            searchField.selectText();

                            // 2ème tentative après un court délai
                            setTimeout(function () {
                                searchField.focus(true, 10);
                                searchField.selectText();

                                // 3ème tentative pour s'assurer
                                setTimeout(function () {
                                    searchField.focus(true, 10);
                                    searchField.selectText();
                                }, 50);
                            }, 100);
                        }

                        // Message d'information
                        /* Ext.toast n'existe pas dans cette version d'ExtJS : le message ne s'affichait jamais et une
                         * erreur JavaScript partait (constat du 13/12) */
                        if (window.PrestigeToast) {
                            PrestigeToast.afficher('Aucun produit trouvé pour : ' + valeur, {niveau: 'info', titre: 'Recherche'});
                        }

                    } else {
                        // Résultats trouvés - navigation normale
                        setTimeout(function () {
                            OGrid.getPlugin('inventaireEditor').startEdit(0, Me.getStockRayonColIndex(OGrid));
                        }, 100);
                    }
                }, 150); // Délai initial
            }
        });
    },
    onbtnprint: function () {
        str_NAME_FILE = "";
        Me.onPdfClick();

    },
    /* retour du 12/12 (point 1e) : sans aucun ecart pour les filtres de l'ecran, F4 ou « Imprimer liste des
     * ecarts » le disent sous le bouton, sans generer de PDF vide. Le nombre est demande au serveur (memes lignes
     * que l'edition). */
    onbtnprintecart: function () {
        var p = Me.filtresImpression();
        Ext.Ajax.request({
            url: '../api/v1/inventaire/ecarts/nombre',
            method: 'GET',
            params: {lg_INVENTAIRE_ID: ref, P_ZONE_ID: p.zone, P_FAMILLEARTICLE_ID: p.famille, P_GROSSISTE_ID: p.grossiste,
                str_FILTER: p.filtre, lg_USER_ID: p.utilisateur},
            success: function (response) {
                var o = Ext.JSON.decode(response.responseText, true) || {};
                /* filtres changes pendant le comptage : on recompte avec ceux de l'ecran, pour ne jamais imprimer un
                 * perimetre different de celui compte (contre-verification du 13/12) */
                if (Ext.encode(Me.filtresImpression()) !== Ext.encode(p)) {
                    Me.onbtnprintecart();
                    return;
                }
                if (o.success === true && o.nombre === 0) {
                    Me.annoncerAucunEcart(p.zone);
                    return;
                }
                str_NAME_FILE = "ecart";
                Me.onPdfClick();
            },
            failure: function () {
                str_NAME_FILE = "ecart";
                Me.onPdfClick();
            }
        });
    },
    /* filtres courants de l'ecran, tels que les impressions les transmettent */
    filtresImpression: function () {
        var v = function (id) {
            var c = Ext.getCmp(id);
            var x = c ? c.getValue() : null;
            return x === null || x === undefined ? '' : x;
        };
        var zone = Ext.getCmp('lg_ZONE_GEO_ID') ? Ext.getCmp('lg_ZONE_GEO_ID').zoneChoisie() : null;
        return {zone: zone === null || zone === undefined ? '' : zone, famille: v('lg_FAMILLEARTICLE_ID'),
            grossiste: v('lg_GROSSISTE_ID'), filtre: v('str_TYPE'), utilisateur: v('lg_USER_ID')};
    },
    annoncerAucunEcart: function (zone) {
        var combo = Ext.getCmp('lg_ZONE_GEO_ID');
        var libelle = zone && combo ? combo.getRawValue() : '';
        var bouton = Ext.getCmp('btn_print_ecart');
        var texte = 'Aucun écart' + (libelle ? ' sur l\'emplacement « ' + libelle + ' »' : ' dans cet inventaire')
                + ' : pas de liste à imprimer.';
        if (Me.bulleAucunEcart) {
            Me.bulleAucunEcart.remove();
        }
        var bulle = Ext.getBody().createChild({tag: 'div', cls: 'inv-aucun-ecart', role: 'status',
            html: Ext.String.htmlEncode(texte)});
        if (bouton && bouton.rendered) {
            bulle.alignTo(bouton.el, 'bl-tl', [0, -4]);
        } else {
            bulle.center();
        }
        Me.bulleAucunEcart = bulle;
        Ext.defer(function () {
            if (Me.bulleAucunEcart === bulle) {
                bulle.remove();
                Me.bulleAucunEcart = null;
            }
        }, 5000);
    },
    onbtnprintalert: function () {
        str_NAME_FILE = "alerte";
        Me.onPdfClick();

    },
    /* collecte des filtres courants de l'ecran, utilisee par l'impression PDF */
    getCurrentFilterParams: function () {
        var params = {
            lg_INVENTAIRE_ID: ref,
            str_TYPE: "",
            search_value: Ext.getCmp('rechecher') ? (Ext.getCmp('rechecher').getValue() || "") : "",
            lg_FAMILLEARTICLE_ID: "",
            lg_ZONE_GEO_ID: "",
            lg_GROSSISTE_ID: "",
            lg_USER_ID: ""
        };
        if (Ext.getCmp('str_TYPE') && Ext.getCmp('str_TYPE').getValue() !== null) {
            params.str_TYPE = Ext.getCmp('str_TYPE').getValue();
        }
        if (Ext.getCmp('lg_FAMILLEARTICLE_ID') && Ext.getCmp('lg_FAMILLEARTICLE_ID').getValue() !== null) {
            params.lg_FAMILLEARTICLE_ID = Ext.getCmp('lg_FAMILLEARTICLE_ID').getValue();
        }
        if (Ext.getCmp('lg_ZONE_GEO_ID') && Ext.getCmp('lg_ZONE_GEO_ID').zoneChoisie() !== null) {
            params.lg_ZONE_GEO_ID = Ext.getCmp('lg_ZONE_GEO_ID').zoneChoisie();
        }
        if (Ext.getCmp('lg_GROSSISTE_ID') && Ext.getCmp('lg_GROSSISTE_ID').getValue() !== null) {
            params.lg_GROSSISTE_ID = Ext.getCmp('lg_GROSSISTE_ID').getValue();
        }
        if (Ext.getCmp('lg_USER_ID') && Ext.getCmp('lg_USER_ID').getValue() !== null) {
            params.lg_USER_ID = Ext.getCmp('lg_USER_ID').getValue();
        }
        return params;
    },

    /* impression PDF (Jasper) de TOUTES les lignes du filtre courant : la
     * grille paginee ne contient qu'une page. Le modele avec ou sans stock
     * machine est choisi cote serveur (privilege / case 'Afficher stock'). */
    onbtnprintfiltre: function () {
        var p = Me.getCurrentFilterParams();
        /* Le PDF applique le filtre dans son modele JasperReports, qui ne connait pas encore
         * 'NEGATIF' : il imprimerait toutes les lignes sous le titre « Tous les articles ».
         * Mieux vaut le dire que sortir un etat qui ne correspond pas a l'ecran. */
        if (p.str_TYPE === 'NEGATIF') {
            Ext.MessageBox.show({
                title: 'Impression indisponible',
                width: 420,
                msg: 'Le filtre « Articles encore négatifs » n\'est pas encore pris en charge par l\'état PDF.'
                        + '<br/>La liste reste consultable à l\'écran.',
                buttons: Ext.MessageBox.OK,
                icon: Ext.MessageBox.INFO
            });
            return;
        }
        var chkShowStock = Ext.getCmp('chk_show_stock_print');
        p.showStock = (chkShowStock && chkShowStock.getValue()) ? 'true' : 'false';
        /* plan du 08/11, point 17 : le filtre « Prix achat > prix vente » s'imprime par le service REST, avec les
           lignes memes de l'ecran (le modele de l'officine ne connait pas ce filtre) */
        /* plan du 09/11, point 12 : « Vendus après la création de l'inventaire », meme service REST */
        /* retour du 13/12 : lignes commentees, edition par l'API REST (memes lignes que l'ecran) */
        if (p.str_TYPE === 'COMMENTE') {
            window.open('../api/v1/inventaire/commentaires/pdf?' + Ext.Object.toQueryString(p));
            return;
        }
        if (p.str_TYPE === 'PAF_SUP_PV' || p.str_TYPE === 'VENDUS_APRES') {
            Ext.Ajax.request({url: '../api/v1/inventaire/filtre/pdf', method: 'GET', params: p, timeout: 240000,
                success: function (r) {
                    var o = Ext.decode(r.responseText, true) || {};
                    if (o.success && o.url) {
                        window.open('..' + o.url, '_blank');
                    } else if (window.PrestigeToast) {
                        PrestigeToast.afficher(o.msg || 'Le PDF n’a pas pu être généré.', {niveau: 'erreur', titre: 'Impression'});
                    }
                },
                failure: function (r) {
                    if (window.PrestigeToast) {
                        PrestigeToast.afficher('Le serveur n’a pas répondu (' + r.status + ').', {niveau: 'erreur', titre: 'Impression'});
                    }
                }});
            return;
        }
        var linkUrl = '../webservices/stockmanagement/inventaire/ws_generate_pdf_filtre.jsp?'
                + Ext.Object.toQueryString(p);
        window.open(linkUrl);
    },
    onRemoveClick: function (grid, rowIndex) {
        PrestigeConfirmation.ligne('Message', 'Confirmer la suppresssion', function () {
                        var rec = grid.getStore().getAt(rowIndex);
                        Ext.Ajax.request({
                            // Retrait d'un article de l'inventaire par le service REST, en
                            // remplacement du mode deleteInventaireFamille de la JSP.
                            url: '../api/v1/inventaire/ligne/supprimer',
                            method: 'POST',
                            jsonData: {
                                lg_INVENTAIRE_FAMILLE_ID: rec.get('lg_INVENTAIRE_FAMILLE_ID')
                            },
                            success: function (response)
                            {
                                var object = Ext.JSON.decode(response.responseText, false);
                                if (object.success === 0) {
                                    Ext.MessageBox.alert('Error Message', object.errors);
                                    return;
                                } else {
                                    Ext.MessageBox.alert('Confirmation', object.errors);
                                }
                                grid.getStore().reload();
                            },
                            failure: function (response)
                            {
                                var object = Ext.JSON.decode(response.responseText, false);

                                console.log("Bug " + response.responseText);
                                Ext.MessageBox.alert('Error Message', response.responseText);

                            }
                        });
                        return;
                    });


    }

    ,
    onbtnexportExcel: function () {

        window.location = '../ExportInventaire?lg_INVENTAIRE_ID=' + ref + "&format=Excel";
    },
    onbtnexportCsv: function () {

        window.location = '../ExportInventaire?lg_INVENTAIRE_ID=' + ref + "&format=csv";
    },
    /* export des seuls ecarts, format cip;quantite (ecart signe) */
    onbtnexportEcart: function () {

        window.location = '../ExportInventaire?lg_INVENTAIRE_ID=' + ref + "&format=ecart";
    },

    onbtnImporter: function (button) {
        var fenetre = button.up('window'),
                formulaire = fenetre.down('form');
        if (!formulaire.isValid()) {
            return;
        }
        /* Mode choisi dans la fenetre : transmis dans l'URL comme l'identifiant d'inventaire.
         * En l'absence de choix lisible, on retombe sur l'addition, mode historique. */
        var groupeMode = formulaire.down('#grp_mode_import'),
                valeurMode = groupeMode ? groupeMode.getValue() : null,
                modeImport = (valeurMode && valeurMode.mode_import === 'ECRASEMENT') ? 'ECRASEMENT' : 'ADDITION';
        formulaire.submit({
            url: '../ImportInventaire?lg_INVENTAIRE_ID=' + ref + '&mode_import=' + modeImport,
            waitMsg: 'Veuillez patienter le temps du telechargemetnt du fichier...',
            timeout: 2400000,
            success: function (formulaire, action) {
                const result = Ext.JSON.decode(action.response.responseText, true);
                console.log(result);
                if (result.statut === 1) {

                    Ext.Msg.show({
                        title: 'Confirmation',
                        msg: result.success,
                        buttons: Ext.Msg.OK,
                        icon: Ext.Msg.INFO,
                        fn: function () {
                            // Recharger le store et fermer la fenêtre
                            var OGridStore = Ext.getCmp('gridpanelInventaireID').getStore();
                            /* plan du 19/11, point 4 : une seule requete (load() puis loadPage(1) en envoyaient deux) */
                            OGridStore.loadPage(1);
                            fenetre.close();

                            // Vérifier et traiter les lignes ignorées
                            if (result.ignored && result.ignored > 0 && result.ignoredCsv) {
                                setTimeout(function () {
                                    var filename = 'lignes_ignorees_' + new Date().toISOString().slice(0, 10) + '.csv';
                                    var csvContent = result.ignoredCsv;

                                    // Téléchargement automatique
                                    var hiddenElement = document.createElement('a');
                                    hiddenElement.href = 'data:text/csv;charset=utf-8,' + encodeURI(csvContent);
                                    hiddenElement.target = '_blank';
                                    hiddenElement.download = filename;
                                    hiddenElement.click();

                                }, 500);
                            }
                        }
                    });
                } else {
                    Ext.MessageBox.alert('Erreur', result.success);
                }

                var bouton = button.up('window');
                bouton.close();
            },
            failure: function (formulaire, action) {
                Ext.MessageBox.alert('Erreur', 'Erreur  ' + action.result.errors);
            }
        });

    },
    // Fonction pour télécharger le CSV
    downloadIgnoredCsv: function (csvData, filename) {
        try {
            // Créer un blob à partir des données CSV
            var blob = new Blob(["\uFEFF" + csvData], {type: 'text/csv;charset=utf-8;'});

            // Créer un lien de téléchargement
            var link = document.createElement('a');
            var url = URL.createObjectURL(blob);

            // Configurer le lien
            link.setAttribute('href', url);
            link.setAttribute('download', filename);
            link.style.visibility = 'hidden';

            // Ajouter le lien au DOM et déclencher le clic
            document.body.appendChild(link);
            link.click();

            // Nettoyer
            setTimeout(function () {
                document.body.removeChild(link);
                window.URL.revokeObjectURL(url);
            }, 100);
        } catch (e) {
            console.error("Erreur lors du téléchargement du CSV:", e);
            Ext.Msg.alert('Erreur', 'Impossible de générer le fichier des lignes ignorées.');
        }
    }
    ,
    onbtncloturer: function (button) {
        Ext.MessageBox.confirm('Message',
                'Confirmer la cloture de l\'inventare',
                function (btn) {
                    if (btn === 'yes') {
                        Me.lancerCloture();
                    }
                });
    },

    /* Cloture avec avancement reel (retour du 13/09) : le serveur franchit des etapes (stock rayon, stock par
       type, ... en-tete) et l'ecran les lit toutes les 300 ms ; rien n'est simule. A la fin, un recapitulatif
       chiffre remplace le simple message. */
    lancerCloture: function () {
        var debut = Date.now();
        var barre = Ext.create('Ext.ProgressBar', {width: 440, text: 'Démarrage...'});
        var etat = Ext.create('Ext.Component', {itemId: 'etatCloture', width: 440, margin: '8 0 0 0', style: 'font-size:12px;color:#34495e;', html: 'Préparation de la clôture'});
        var fenetre = Ext.create('Ext.window.Window', {
            title: 'Clôture de l\'inventaire',
            itemId: 'fenetreCloture',
            modal: true,
            closable: false,
            width: 480,
            bodyPadding: 16,
            layout: {type: 'vbox', align: 'stretch'},
            items: [barre, etat]
        });
        fenetre.show();
        var sondage = Ext.TaskManager.start({
            interval: 300,
            run: function () {
                Ext.Ajax.request({
                    url: '../api/v1/commande/clotureinventaire/' + ref + '/etat',
                    method: 'GET',
                    success: function (r) {
                        var e = Ext.JSON.decode(r.responseText, true);
                        if (!e || e.inconnu || fenetre.isDestroyed) {
                            return;
                        }
                        var pct = Math.max(0, Math.min(100, e.pourcentage || 0));
                        barre.updateProgress(pct / 100, 'Étape ' + Math.max(1, e.etape) + ' / ' + e.totalEtapes + '  -  ' + pct + ' %', true);
                        etat.update('<b>' + Ext.String.htmlEncode(e.libelle || '') + '</b><br/>' + Ext.util.Format.number(e.lignesTraitees || 0, '0,000') + ' ligne(s) traitée(s)');
                    }
                });
            }
        });
        Ext.Ajax.request({
            method: 'PUT',
            headers: {'Content-Type': 'application/json'},
            url: '../api/v1/commande/clotureinventaire/' + ref,
            timeout: 18000000,
            callback: function () {
                Ext.TaskManager.stop(sondage);
            },
            success: function (response) {
                var result = Ext.JSON.decode(response.responseText, true) || {};
                if (result.success) {
                    barre.updateProgress(1, 'Terminé  -  100 %', true);
                    /* dernier etat lu apres la fin : le libelle ne doit pas rester sur une etape intermediaire */
                    Ext.Ajax.request({
                        url: '../api/v1/commande/clotureinventaire/' + ref + '/etat',
                        method: 'GET',
                        callback: function (o, ok, r) {
                            var e = ok ? Ext.JSON.decode(r.responseText, true) : null;
                            if (!fenetre.isDestroyed) {
                                etat.update('<b>Terminé</b><br/>' + Ext.util.Format.number((e && e.lignesTraitees) || 0, '0,000') + ' ligne(s) traitée(s)');
                            }
                            Ext.defer(function () {
                                fenetre.close();
                                Me.afficherRecapCloture(result.recap || {}, Date.now() - debut);
                            }, 500);
                        }
                    });
                } else {
                    fenetre.close();
                    Ext.MessageBox.show({
                        title: 'Avertissement',
                        width: 320,
                        msg: result.msg || 'La clôture n\'a pas abouti',
                        buttons: Ext.MessageBox.OK,
                        icon: Ext.MessageBox.ERROR,
                        fn: function () {
                            Me.onbtnback();
                        }
                    });
                }
            },
            failure: function (response) {
                fenetre.close();
                Ext.Msg.alert("Message", 'Erreur du serveur ' + response.status);
            }
        });
    },

    /* Recapitulatif de la cloture : les chiffres sont ceux du serveur, l'animation ne fait que les faire monter. */
    afficherRecapCloture: function (recap, dureeEcranMs) {
        var duree = recap.dureeMs != null ? recap.dureeMs : dureeEcranMs;
        var lignes = [
            {cle: 'lignes', libelle: 'Lignes retenues', valeur: recap.lignes || 0, couleur: '#2E75B6'},
            {cle: 'ecarts', libelle: 'Écarts appliqués', valeur: recap.ecarts || 0, couleur: '#B02A37',
                part: recap.pourcentageEcart || 0},
            {cle: 'sansEcart', libelle: 'Produits sans écart', valeur: recap.sansEcart || 0, couleur: '#1E7E34',
                part: recap.pourcentageConforme || 0}
        ];
        var html = '<div class="recap-cloture">';
        Ext.each(lignes, function (l) {
            /* la part que la ligne represente : c'est elle qui dit l'ampleur de l'ecart */
            var part = l.part === undefined ? '' : '<span class="rc-part">' + Ext.util.Format.number(l.part, '0.00').replace('.', ',') + ' %</span>';
            html += '<div class="rc-ligne"><span class="rc-lib">' + l.libelle + '</span><span class="rc-chiffres">'
                    + '<span class="rc-val" data-cle="' + l.cle + '" style="color:' + l.couleur + ';">0</span>' + part + '</span></div>';
        });
        html += '<div class="rc-pied">' + (recap.reserve ? 'Inventaire réserve : seul le stock réserve a été mis à jour.' : 'Stock rayon, stock par type, mouvements et historique mis à jour.') + '<br/>Durée : ' + (duree < 1000 ? duree + ' ms' : Ext.util.Format.number(duree / 1000, '0.0') + ' s') + '</div></div>';
        var fenetre = Ext.create('Ext.window.Window', {
            title: 'Inventaire clôturé',
            itemId: 'recapCloture',
            modal: true,
            closable: false,
            width: 480,
            bodyPadding: 16,
            html: html,
            buttons: [{
                    text: 'OK',
                    itemId: 'okRecapCloture',
                    handler: function () {
                        fenetre.close();
                        Me.onbtnback();
                    }
                }]
        });
        fenetre.show();
        /* montee des compteurs vers leur valeur reelle, en 900 ms */
        var t0 = Date.now(), dureeAnim = 900;
        var anim = Ext.TaskManager.start({
            interval: 40,
            run: function () {
                var avancement = Math.min(1, (Date.now() - t0) / dureeAnim);
                var facteur = 1 - Math.pow(1 - avancement, 3);
                Ext.each(lignes, function (l) {
                    var el = fenetre.getEl() && fenetre.getEl().down('.rc-val[data-cle=' + l.cle + ']');
                    if (el) {
                        el.dom.textContent = Ext.util.Format.number(Math.round(l.valeur * facteur), '0,000');
                    }
                });
                if (avancement >= 1 || fenetre.isDestroyed) {
                    Ext.TaskManager.stop(anim);
                }
            }
        });
    },

    onPdfClick: function () {

        var chaine = location.pathname;
        var reg = new RegExp("[/]+", "g");
        var tableau = chaine.split(reg);
        var sitename = tableau[1];
        var P_ZONE_ID = "", P_GROSSISTE_ID = "", P_FAMILLEARTICLE_ID = "", str_FILTER = "", lg_USER_ID = "";
        ;
        if (Ext.getCmp('lg_GROSSISTE_ID').getValue() !== null) {
            P_GROSSISTE_ID = Ext.getCmp('lg_GROSSISTE_ID').getValue();
        }
        if (Ext.getCmp('str_TYPE').getValue() !== null) {
            str_FILTER = Ext.getCmp('str_TYPE').getValue();
        }
        if (Ext.getCmp('lg_FAMILLEARTICLE_ID').getValue() !== null) {
            P_FAMILLEARTICLE_ID = Ext.getCmp('lg_FAMILLEARTICLE_ID').getValue();
        }
        if (Ext.getCmp('lg_USER_ID').getValue() !== null) {
            lg_USER_ID = Ext.getCmp('lg_USER_ID').getValue();
        }
        if (Ext.getCmp('lg_ZONE_GEO_ID').zoneChoisie() !== null) {
            P_ZONE_ID = Ext.getCmp('lg_ZONE_GEO_ID').zoneChoisie();
        }
        // alert(str_FILTER);
        // return;
        /* case 'Afficher stock' : pilote la presence de la colonne stock a l'impression */
        var chkShowStock = Ext.getCmp('chk_show_stock_print');
        var showStock = (chkShowStock && chkShowStock.getValue()) ? 'true' : 'false';
        var linkUrl = url_services_pdf_fiche_inventaire + '?lg_INVENTAIRE_ID=' + ref + "&str_NAME_FILE=" + str_NAME_FILE + '&P_ZONE_ID=' + P_ZONE_ID + '&P_FAMILLEARTICLE_ID=' + P_FAMILLEARTICLE_ID + '&P_GROSSISTE_ID=' + P_GROSSISTE_ID + "&str_FILTER=" + str_FILTER + "&lg_USER_ID=" + lg_USER_ID + "&showStock=" + showStock;
        /* liste des ecarts par l'API REST ; « Afficher réserve : OUI » ajoute la colonne du stock reserve, lu au moment
         * de l'impression (plan du 27/12 : la meme edition sans la reserve, avant : ancien modele) */
        var chkShowReserve = Ext.getCmp('chk_show_reserve_print');
        if (str_NAME_FILE === "ecart") {
            linkUrl = '../api/v1/inventaire/ecarts/pdf?' + Ext.Object.toQueryString({lg_INVENTAIRE_ID: ref,
                P_ZONE_ID: P_ZONE_ID || '', P_FAMILLEARTICLE_ID: P_FAMILLEARTICLE_ID || '', P_GROSSISTE_ID: P_GROSSISTE_ID || '',
                str_FILTER: str_FILTER || '', lg_USER_ID: lg_USER_ID || '', showStock: showStock, showReserve: chkShowReserve && chkShowReserve.getValue() ? 'true' : 'false'});
        }
        if (str_NAME_FILE === "alerte") {

            linkUrl = url_services_pdf_fiche_inventaire + '?lg_INVENTAIRE_ID=' + ref + "&str_NAME_FILE=" + str_NAME_FILE + "&P_ALERTE=" + KEY_MAX_VALUE_INVENTAIRE + '&P_ZONE_ID=' + P_ZONE_ID + '&P_FAMILLEARTICLE_ID=' + P_FAMILLEARTICLE_ID + '&P_GROSSISTE_ID=' + P_GROSSISTE_ID + "&lg_USER_ID=" + lg_USER_ID + "&showStock=" + showStock;
        }

//        alert("Ok ca marche " + linkUrl);
//        return;
        window.open(linkUrl);

//        var xtype = "";
//        xtype = "inventaire";
//        testextjs.app.getController('App').onLoadNewComponentWithDataSource(xtype, "", "", "");

    },

    findColumnByDataIndex: function (grid, columnIndex) {

        return  grid.headerCt.getHeaderAtIndex(columnIndex);
    },

    /* recherche une colonne (meme cachee) par son dataIndex : les index
     * numeriques ne sont plus fiables depuis que des colonnes sont
     * masquees/reaffichables par le menu de colonnes */
    findColumnByName: function (grid, dataIndex) {
        var cols = grid.headerCt.getGridColumns();
        for (var i = 0; i < cols.length; i++) {
            if (cols[i].dataIndex === dataIndex) {
                return cols[i];
            }
        }
        return null;
    },

    /* index VISIBLE de la colonne de saisie 'Stock Rayon' (utilise par le
     * plugin d'edition qui compte uniquement les colonnes visibles) */
    getStockRayonColIndex: function (grid) {
        var cols = grid.headerCt.getVisibleGridColumns();
        for (var i = 0; i < cols.length; i++) {
            if (cols[i].dataIndex === 'int_NUMBER_AVAILABLE') {
                return i;
            }
        }
        return 0;
    },

    /* Alerte de quantite dans la cellule (retour du 05/12). La touche qui arrive (Entree ou Echap) ne doit pas fermer
     * la saisie : l'editeur de cellule lit son reglage pendant le meme appui, juste apres ce champ ; on le coupe pour
     * cet appui seulement. */
    /* une seule ligne marquee : celle de la saisie ouverte, aucune sinon */
    marquerLigneEnCours: function () {
        var grid = Ext.getCmp('gridpanelInventaireID');
        if (!grid || grid.isDestroyed || !grid.rendered) {
            return;
        }
        var plugin = grid.getPlugin('inventaireEditor');
        var vue = grid.getView();
        var courante = plugin && plugin.editing && plugin.context ? vue.getNode(plugin.context.record) : null;
        Ext.each(vue.getEl().query('.row-editing-active'), function (ligne) {
            if (ligne !== courante) {
                Ext.fly(ligne).removeCls('row-editing-active');
            }
        });
        if (courante) {
            Ext.fly(courante).addCls('row-editing-active');
        }
    },

    /* point 1c : chiffre de la cellule qui vient de s'ouvrir selectionne, quel que soit le navigateur */
    /* retour du 13/12 : bulle de commentaire sous le badge de la ligne. Entree enregistre (vide = retire) et revient a
     * la quantite de la ligne ; Echap revient a la quantite sans enregistrer ; un clic ailleurs referme la bulle. Une
     * seule bulle, reutilisee ; le commentaire ne compte pas la ligne. */
    ouvrirCommentaire: function (record, td) {
        var grid = Ext.getCmp('gridpanelInventaireID');
        var plugin = grid.getPlugin('inventaireEditor');
        if (plugin.editing) {
            plugin.cancelEdit();
        }
        Me.fermerCommentaire();
        var c = record.raw ? String(record.raw.str_COMMENTAIRE || '') : '';
        var bulle = document.createElement('div');
        bulle.id = 'inv-bulle-commentaire';
        bulle.className = 'inv-bulle-commentaire';
        bulle.innerHTML = '<div class="inv-bulle-titre"></div>'
                + '<input type="text" maxlength="255" autocomplete="off" spellcheck="true" placeholder="Correction à faire, à ne pas oublier">'
                + '<div class="inv-bulle-aide"><b>Entrée</b> enregistrer &middot; <b>Échap</b> revenir sans enregistrer &middot; vide = retirer</div>'
                + '<div class="inv-bulle-msg"></div>';
        bulle.querySelector('.inv-bulle-titre').textContent = 'Commentaire · ' + (record.get('int_CIP') || '') + ' · '
                + (record.get('str_DESCRIPTION') || '');
        document.body.appendChild(bulle);
        var r = td.getBoundingClientRect();
        var largeur = Math.min(440, window.innerWidth - 16);
        var gauche = Math.max(8, Math.min(r.left - 10, window.innerWidth - largeur - 8));
        bulle.style.width = largeur + 'px';
        bulle.style.left = gauche + 'px';
        var dessous = r.bottom + 6 + bulle.offsetHeight <= window.innerHeight - 8;
        bulle.style.top = (dessous ? r.bottom + 6 : Math.max(8, r.top - 6 - bulle.offsetHeight)) + 'px';
        bulle.className += dessous ? ' inv-bulle-dessous' : ' inv-bulle-dessus';
        bulle.style.setProperty('--fleche', Math.max(10, r.left + r.width / 2 - gauche - 7) + 'px');
        var champ = bulle.querySelector('input');
        champ.value = c;
        var id = record.get('lg_INVENTAIRE_FAMILLE_ID');
        var revenir = function () {
            Me.fermerCommentaire();
            var st = grid.getStore();
            var rec = st.findRecord('lg_INVENTAIRE_FAMILLE_ID', id, 0, false, true, true);
            if (rec && !Me.consultation) {
                plugin.startEdit(st.indexOf(rec), Me.getStockRayonColIndex(grid));
                Me.selectionnerSaisie();
            }
        };
        var envoi = false;
        champ.addEventListener('keydown', function (e) {
            e.stopPropagation();
            if (e.key === 'Escape') {
                e.preventDefault();
                revenir();
            } else if (e.key === 'Enter') {
                e.preventDefault();
                if (envoi) {
                    return;
                }
                envoi = true;
                Ext.Ajax.request({
                    url: '../api/v1/inventaire/ligne/commentaire',
                    method: 'POST',
                    jsonData: {lg_INVENTAIRE_FAMILLE_ID: id, str_COMMENTAIRE: champ.value},
                    success: function (rep) {
                        var o = Ext.JSON.decode(rep.responseText, true) || {};
                        if (record.raw) {
                            record.raw.str_COMMENTAIRE = o.str_COMMENTAIRE || '';
                        }
                        if (grid.isDestroyed) {
                            return;
                        }
                        var st = grid.getStore();
                        /* bulle fermee entre-temps (clic ailleurs, autre ligne) : le curseur parti ailleurs n'est pas
                         * repris ; seul le badge est mis a jour (contre-verification du 13/12) */
                        var toujoursOuverte = document.getElementById('inv-bulle-commentaire') === bulle;
                        /* filtre « Lignes commentées » et commentaire retire : la ligne sort de la liste, comme a
                         * l'impression (contre-verification du 13/12) */
                        if (!o.str_COMMENTAIRE && Ext.getCmp('str_TYPE') && Ext.getCmp('str_TYPE').getValue() === 'COMMENTE') {
                            if (toujoursOuverte) {
                                Me.fermerCommentaire();
                            }
                            st.load();
                            return;
                        }
                        if (st.indexOf(record) >= 0) {
                            grid.getView().refreshNode(st.indexOf(record));
                        }
                        if (toujoursOuverte) {
                            revenir();
                        }
                    },
                    failure: function (rep) {
                        envoi = false;
                        var o = Ext.JSON.decode(rep.responseText, true) || {};
                        var msg = bulle.querySelector('.inv-bulle-msg');
                        if (msg) {
                            msg.textContent = o.errors || ('Commentaire non enregistré (serveur : ' + rep.status + ').');
                        }
                        champ.focus();
                    }
                });
            }
        });
        champ.addEventListener('keypress', function (e) {
            e.stopPropagation();
        });
        champ.addEventListener('keyup', function (e) {
            e.stopPropagation();
        });
        /* clic hors de la bulle : elle se referme sans enregistrer */
        Me.clicHorsBulle = function (e) {
            if (!bulle.contains(e.target)) {
                Me.fermerCommentaire();
            }
        };
        Ext.defer(function () {
            if (Me.clicHorsBulle) {
                document.addEventListener('mousedown', Me.clicHorsBulle, true);
            }
        }, 1);
        /* le clic sur la cellule rend ensuite le curseur a la grille (selection de cellule) : on le reprend aussitot
         * apres, tant que la bulle est ouverte et que le curseur n'est pas parti dans un autre champ */
        var prendre = function () {
            var a = document.activeElement;
            if (document.getElementById('inv-bulle-commentaire') === bulle && a !== champ
                    && (!a || a === document.body || Ext.getCmp('gridpanelInventaireID').getEl().dom.contains(a))) {
                champ.focus();
                champ.select();
            }
        };
        champ.focus();
        champ.select();
        Ext.defer(prendre, 1);
        Ext.defer(prendre, 60);
    },
    /* cahier des charges du 13/12 : droit de la MAJ rapide de la reserve en inventaire, lu une fois a l'ouverture */
    chargerDroitMajReserve: function () {
        Me.majReserveAutorisee = false;
        Ext.Ajax.request({
            url: '../api/v1/inventaire/privilege-stock',
            success: function (response) {
                var o = Ext.JSON.decode(response.responseText, true);
                Me.majReserveAutorisee = !!(o && o.majReserve === true);
                var b = Ext.getCmp('btn_print_maj_reserve');
                if (b && Me.majReserveAutorisee && Me.getOdatasource().str_TYPE !== 'reserve') {
                    b.setVisible(true);
                }
                var grid = Ext.getCmp('gridpanelInventaireID');
                if (Me.majReserveAutorisee && grid && !grid.isDestroyed && grid.getView().rendered) {
                    grid.getView().refresh();
                }
            }
        });
    },
    majReserveModifiable: function (record) {
        return !!(Me.majReserveAutorisee && !Me.consultation && Me.getOdatasource().str_TYPE !== 'reserve'
                && record && record.raw && record.raw.bool_RESERVE === true);
    },
    ecartBulle: function (n) {
        n = Number(n);
        if (!n) {
            return '<span class="inv-ecart-nul">0</span>';
        }
        return '<span class="inv-ecart-bulle ' + (n > 0 ? 'inv-ecart-surplus' : 'inv-ecart-manquant') + '">'
                + (n > 0 ? '+' + n : '−' + (-n)) + '</span>';
    },
    rendreMajReserve: function (r, m) {
        var raw = r && r.raw ? r.raw : {};
        var modifiable = Me.majReserveModifiable(r);
        var t = '';
        if (raw.int_MAJ_QTE !== undefined && raw.int_MAJ_QTE !== null) {
            if (Number(raw.int_MAJ_QTE) !== 0) {
                t = 'MAJ : ' + raw.int_RAYON_APRES + ' / ' + raw.int_RESERVE_DEDUITE;
            }
            if (raw.int_RESERVE_COMPTEE !== undefined && raw.int_RESERVE_COMPTEE !== null) {
                t += (t ? ' · réserve comptée ' : 'Réserve comptée ') + raw.int_RESERVE_COMPTEE + ' '
                        + Me.ecartBulle(raw.int_ECART_RESERVE);
            }
        }
        if (t) {
            if (m) {
                m.tdAttr = 'data-qtip="' + Ext.String.htmlEncode(Ext.String.htmlEncode(raw.str_MAJ_LIBELLE || ''))
                        + (modifiable ? Ext.String.htmlEncode(' (clic pour modifier)') : '') + '"';
            }
            /* crayon en tete : un libelle long ne le pousse jamais hors de la cellule */
            return (modifiable ? '<span class="inv-maj-bouton inv-maj-plein">&#9998;</span> ' : '') + '<span class="inv-maj-texte">' + t + '</span>';
        }
        if (modifiable) {
            if (m) {
                m.tdAttr = 'data-qtip="MAJ rapide de la réserve, réserve comptée"';
            }
            return '<span class="inv-maj-bouton">&#8645; MAJ</span>';
        }
        if (Me.reserveCreable(r)) {
            if (m) {
                m.tdAttr = 'data-qtip="Créer la réserve de ce produit (stock réserve 0, seuils mini et maxi à 1)"';
            }
            return '<span class="inv-maj-bouton inv-reserve-creer">+ Réserve</span>';
        }
        return '';
    },
    /* plan du 27/12, point 1.3 : reserve inexistante constatee a l'inventaire */
    reserveCreable: function (record) {
        return !!(Me.majReserveAutorisee && !Me.consultation && Me.getOdatasource().str_TYPE !== 'reserve'
                && record && record.raw && record.raw.bool_RESERVE === false && record.raw.bool_DECONDITIONNE !== true);
    },
    creerReserve: function (record) {
        Ext.Ajax.request({
            url: '../api/v1/inventaire/ligne/creer-reserve',
            method: 'POST',
            jsonData: {lg_INVENTAIRE_FAMILLE_ID: record.get('lg_INVENTAIRE_FAMILLE_ID')},
            callback: function (o, ok, reponse) {
                var r = Ext.JSON.decode(reponse && reponse.responseText, true) || {};
                if (!r.success) {
                    PrestigeToast.afficher(r.errors || r.msg || 'La réserve n\'a pas été créée : le serveur n\'a pas répondu.',
                            {niveau: 'erreur', titre: 'Création de la réserve'});
                    return;
                }
                record.raw.bool_RESERVE = true;
                if (record.get('is_AUTHORIZE_STOCK') === true) {
                    record.raw.int_STOCK_RAPPEL = 0;
                }
                var grid = Ext.getCmp('gridpanelInventaireID');
                var rang = grid && !grid.isDestroyed ? grid.getStore().indexOf(record) : -1;
                if (rang >= 0) {
                    grid.getView().refreshNode(rang);
                }
                PrestigeToast.afficher('Réserve créée : stock réserve 0, seuils mini et maxi à 1.', {niveau: 'ok', titre: 'Réserve'});
            }
        });
    },
    /* bulle de MAJ rapide de la reserve sous la ligne : meme ergonomie que le commentaire (Entree enregistre et revient
     * a la quantite, Echap revient sans enregistrer, clic ailleurs ferme). Les valeurs sont relues a l'ouverture. */
    ouvrirMajReserve: function (record, td) {
        var grid = Ext.getCmp('gridpanelInventaireID');
        var plugin = grid.getPlugin('inventaireEditor');
        if (plugin.editing) {
            plugin.cancelEdit();
        }
        Me.fermerCommentaire();
        var id = record.get('lg_INVENTAIRE_FAMILLE_ID');
        var bulle = document.createElement('div');
        bulle.id = 'inv-bulle-commentaire';
        bulle.className = 'inv-bulle-commentaire inv-bulle-maj';
        bulle.innerHTML = '<div class="inv-bulle-titre"></div>'
                + '<div class="inv-maj-machine">Lecture du stock…</div>'
                + '<div class="inv-maj-champs">'
                + '<label>Nouveau rayon<input type="text" inputmode="numeric" class="inv-maj-rayon" autocomplete="off"></label>'
                + '<label>ou nouvelle réserve<input type="text" inputmode="numeric" class="inv-maj-reserve" autocomplete="off"></label>'
                + '<label>Réserve comptée<input type="text" inputmode="numeric" class="inv-maj-comptee" autocomplete="off"></label>'
                + '</div>'
                + '<div class="inv-maj-apercu"></div>'
                + '<div class="inv-bulle-aide"><b>Entrée</b> enregistrer &middot; <b>Échap</b> revenir sans enregistrer &middot; tout vide = retirer la MAJ &middot; rien ne bouge en stock avant la clôture</div>'
                + '<div class="inv-bulle-msg"></div>';
        bulle.querySelector('.inv-bulle-titre').textContent = 'MAJ rapide · ' + (record.get('int_CIP') || '') + ' · '
                + (record.get('str_DESCRIPTION') || '');
        document.body.appendChild(bulle);
        var r = td.getBoundingClientRect();
        var largeur = Math.min(520, window.innerWidth - 16);
        var gauche = Math.max(8, Math.min(r.right - largeur + 10, window.innerWidth - largeur - 8));
        bulle.style.width = largeur + 'px';
        bulle.style.left = gauche + 'px';
        var placer = function () {
            var dessous = r.bottom + 6 + bulle.offsetHeight <= window.innerHeight - 8;
            bulle.style.top = (dessous ? r.bottom + 6 : Math.max(8, r.top - 6 - bulle.offsetHeight)) + 'px';
            bulle.className = bulle.className.replace(/ inv-bulle-(dessous|dessus)/g, '')
                    + (dessous ? ' inv-bulle-dessous' : ' inv-bulle-dessus');
        };
        placer();
        bulle.style.setProperty('--fleche', Math.max(10, r.left + r.width / 2 - gauche - 7) + 'px');
        var champRayon = bulle.querySelector('.inv-maj-rayon');
        var champReserve = bulle.querySelector('.inv-maj-reserve');
        var champComptee = bulle.querySelector('.inv-maj-comptee');
        var apercu = bulle.querySelector('.inv-maj-apercu');
        var msg = bulle.querySelector('.inv-bulle-msg');
        var etat = null;
        var lire = function (c) {
            var t = String(c.value || '').trim();
            return t === '' ? null : (/^\d+$/.test(t) ? parseInt(t, 10) : NaN);
        };
        var calculer = function () {
            if (!etat) {
                return;
            }
            var ry = lire(champRayon), rs = lire(champReserve), rc = lire(champComptee);
            var total = etat.base + etat.reserve, apres = etat.base, deduite = etat.reserve, txt = '';
            if (isNaN(ry) || isNaN(rs) || isNaN(rc)) {
                apercu.innerHTML = '<span class="inv-maj-erreur">Nombre entier attendu.</span>';
                return;
            }
            if (ry !== null) {
                apres = ry;
                deduite = total - ry;
            } else if (rs !== null) {
                deduite = rs;
                apres = total - rs;
            }
            if (apres < 0 || deduite < 0) {
                apercu.innerHTML = '<span class="inv-maj-erreur">Le total machine est ' + total + ' : rayon et réserve ne peuvent pas le dépasser.</span>';
                return;
            }
            txt = 'Rayon après <b>' + apres + '</b> · réserve déduite <b>' + deduite + '</b>';
            if (rc !== null) {
                txt += ' · réserve comptée <b>' + rc + '</b> · écart réserve ' + Me.ecartBulle(rc - deduite);
            }
            apercu.innerHTML = txt;
        };
        var revenir = function () {
            Me.fermerCommentaire();
            var st = grid.getStore();
            var rec = st.findRecord('lg_INVENTAIRE_FAMILLE_ID', id, 0, false, true, true);
            if (rec && !Me.consultation) {
                plugin.startEdit(st.indexOf(rec), Me.getStockRayonColIndex(grid));
                Me.selectionnerSaisie();
            }
        };
        var envoi = false;
        var enregistrer = function () {
            if (envoi || !etat) {
                return;
            }
            var ry = lire(champRayon), rs = lire(champReserve), rc = lire(champComptee);
            if (isNaN(ry) || isNaN(rs) || isNaN(rc)) {
                msg.textContent = 'Nombre entier attendu.';
                return;
            }
            envoi = true;
            Ext.Ajax.request({
                url: '../api/v1/inventaire/ligne/maj-reserve',
                method: 'POST',
                jsonData: {lg_INVENTAIRE_FAMILLE_ID: id, rayon: ry, reserve: ry === null ? rs : null, reserveComptee: rc},
                success: function (rep) {
                    var o = Ext.JSON.decode(rep.responseText, true) || {};
                    var raw = record.raw || {};
                    ['int_MAJ_QTE', 'int_RAYON_APRES', 'int_RESERVE_DEDUITE', 'int_RESERVE_COMPTEE', 'int_ECART_RESERVE',
                        'str_MAJ_LIBELLE'].forEach(function (k) {
                        if (o.retiree || o[k] === undefined) {
                            delete raw[k];
                        } else {
                            raw[k] = o[k];
                        }
                    });
                    if (o.retiree) {
                        delete raw.int_MAJ_QTE;
                    }
                    raw.int_TAUX_MARQUE = o.int_NUMBER_INIT;
                    raw.int_NUMBER_AVAILABLE = o.int_NUMBER;
                    raw.int_QTE_SORTIE = o.int_NUMBER - o.int_NUMBER_INIT;
                    if (o.compteModifie) {
                        raw.bool_COMPTE = true;
                    }
                    if (grid.isDestroyed) {
                        return;
                    }
                    record.set('int_TAUX_MARQUE', o.int_NUMBER_INIT);
                    record.set('int_NUMBER_AVAILABLE', o.int_NUMBER);
                    record.set('int_QTE_SORTIE', o.int_NUMBER - o.int_NUMBER_INIT);
                    record.commit();
                    var st = grid.getStore();
                    if (st.indexOf(record) >= 0) {
                        grid.getView().refreshNode(st.indexOf(record));
                    }
                    if (document.getElementById('inv-bulle-commentaire') === bulle) {
                        revenir();
                    }
                },
                failure: function (rep) {
                    envoi = false;
                    var o = Ext.JSON.decode(rep.responseText, true) || {};
                    msg.textContent = o.errors || o.msg || ('MAJ non enregistrée (serveur : ' + rep.status + ').');
                    champRayon.focus();
                }
            });
        };
        [champRayon, champReserve, champComptee].forEach(function (c) {
            c.addEventListener('keydown', function (e) {
                e.stopPropagation();
                if (e.key === 'Escape') {
                    e.preventDefault();
                    revenir();
                } else if (e.key === 'Enter') {
                    e.preventDefault();
                    enregistrer();
                }
            });
            c.addEventListener('keypress', function (e) {
                e.stopPropagation();
            });
            c.addEventListener('keyup', function (e) {
                e.stopPropagation();
            });
            c.addEventListener('input', function () {
                /* rayon OU reserve : saisir l'un vide l'autre (l'autre se deduit) */
                if (c === champRayon && champRayon.value !== '') {
                    champReserve.value = '';
                } else if (c === champReserve && champReserve.value !== '') {
                    champRayon.value = '';
                }
                msg.textContent = '';
                calculer();
            });
        });
        Me.clicHorsBulle = function (e) {
            if (!bulle.contains(e.target)) {
                Me.fermerCommentaire();
            }
        };
        Ext.defer(function () {
            if (Me.clicHorsBulle) {
                document.addEventListener('mousedown', Me.clicHorsBulle, true);
            }
        }, 1);
        /* tant que la bulle est ouverte, la grille ne garde jamais le curseur (la ligne cliquee le reprend apres le
         * clic, a un moment variable) : il revient aussitot dans le dernier champ de la bulle */
        var dernier = champRayon;
        [champRayon, champReserve, champComptee].forEach(function (c) {
            c.addEventListener('focus', function () {
                dernier = c;
            });
        });
        Me.gardeCurseurBulle = function (e) {
            if (document.getElementById('inv-bulle-commentaire') === bulle && !bulle.contains(e.target)
                    && grid.getEl() && grid.getEl().dom.contains(e.target)) {
                setTimeout(function () {
                    if (document.getElementById('inv-bulle-commentaire') === bulle && !bulle.contains(document.activeElement)) {
                        dernier.focus();
                    }
                }, 0);
            }
        };
        document.addEventListener('focusin', Me.gardeCurseurBulle, true);
        var prendre = function () {
            var a = document.activeElement;
            if (document.getElementById('inv-bulle-commentaire') === bulle && !bulle.contains(a)
                    && (!a || a === document.body || grid.getEl().dom.contains(a))) {
                champRayon.focus();
                champRayon.select();
            }
        };
        /* contre-verification du 13/12 : une saisie commencee avant la reponse du serveur n'est jamais ecrasee ;
         * seconde relecture : champ par champ, la valeur enregistree d'un champ non touche est reprise (sinon elle
         * partait vide a l'enregistrement et s'effacait) */
        var touche = {repartition: false, comptee: false};
        [champRayon, champReserve].forEach(function (c) {
            c.addEventListener('input', function () {
                touche.repartition = true;
            });
        });
        champComptee.addEventListener('input', function () {
            touche.comptee = true;
        });
        champRayon.focus();
        /* la ligne cliquee reprend le curseur apres le clic (surlignage de la ligne active) : reprise jusqu'a 300 ms */
        Ext.defer(prendre, 1);
        Ext.defer(prendre, 60);
        Ext.defer(prendre, 150);
        Ext.defer(prendre, 300);
        Ext.Ajax.request({
            url: '../api/v1/inventaire/ligne/maj-reserve',
            method: 'GET',
            params: {id: id},
            success: function (rep) {
                var o = Ext.JSON.decode(rep.responseText, true) || {};
                if (document.getElementById('inv-bulle-commentaire') !== bulle) {
                    return;
                }
                etat = {base: Number(o.base) || 0, reserve: Number(o.reserve) || 0};
                bulle.querySelector('.inv-maj-machine').innerHTML = 'Machine : rayon <b>' + etat.base
                        + '</b> · réserve <b>' + etat.reserve + '</b> · total <b>' + (etat.base + etat.reserve) + '</b>';
                if (!touche.repartition && o.quantite !== undefined && Number(o.quantite) !== 0) {
                    champRayon.value = String(o.rayon);
                }
                if (!touche.comptee && o.reserveComptee !== undefined) {
                    champComptee.value = String(o.reserveComptee);
                }
                calculer();
                placer();
                prendre();
                if (!touche.repartition && !touche.comptee && document.activeElement === champRayon) {
                    champRayon.select();
                }
            },
            failure: function (rep) {
                var o = Ext.JSON.decode(rep.responseText, true) || {};
                msg.textContent = o.errors || o.msg || ('Stock illisible (serveur : ' + rep.status + ').');
            }
        });
    },
    fermerCommentaire: function () {
        if (Me.gardeCurseurBulle) {
            document.removeEventListener('focusin', Me.gardeCurseurBulle, true);
            Me.gardeCurseurBulle = null;
        }
        if (Me.clicHorsBulle) {
            document.removeEventListener('mousedown', Me.clicHorsBulle, true);
            Me.clicHorsBulle = null;
        }
        var b = document.getElementById('inv-bulle-commentaire');
        if (b && b.parentNode) {
            b.parentNode.removeChild(b);
        }
    },
    /* curseur dans la recherche d'article, texte selectionne pour taper le produit suivant (retour du 13/12) */
    retourRecherche: function () {
        var champ = Ext.getCmp('rechecher');
        if (!champ || champ.isDestroyed) {
            return;
        }
        champ.focus();
        champ.selectText();
    },
    selectionnerSaisie: function () {
        var grid = Ext.getCmp('gridpanelInventaireID');
        var selectionner = function () {
            var plugin = grid && !grid.isDestroyed ? grid.getPlugin('inventaireEditor') : null;
            var ed = plugin && plugin.editing ? plugin.activeEditor : null;
            if (ed && ed.field && ed.field.inputEl && document.activeElement === ed.field.inputEl.dom) {
                ed.field.selectText();
            }
        };
        Ext.defer(selectionner, 1);
        Ext.defer(selectionner, 40);
    },

    /* retour du 12/12 : styles de l'ecran (points 1b, 1d, 1e, 1g), poses une seule fois */
    poserStyles: function () {
        if (Ext.get('inv-travaux-css')) {
            return;
        }
        Ext.util.CSS.createStyleSheet(
                /* 1b : ligne surlignee (fleches ou souris) de la liste des emplacements : fond ambre franc, texte
                 * sombre et gras (avant : bleu tres pale sur blanc) ; ligne de la valeur en cours : bleu nuit */
                '.inv-liste-emplacement .x-boundlist-item.x-boundlist-item-over {'
                + ' background: #ffc107 !important; color: #1a1a1a !important; font-weight: 700; }'
                + '.inv-liste-emplacement .x-boundlist-item.x-boundlist-selected {'
                + ' background: #1e3a5f !important; color: #fff !important; font-weight: 700; }'
                + '.inv-liste-emplacement .x-boundlist-item.x-boundlist-selected.x-boundlist-item-over {'
                + ' background: #0d47a1 !important; color: #fff !important; }'
                /* 1d : prix de vente en rouge */
                + '#gridpanelInventaireID .inv-cell-prix-vente .x-grid-cell-inner { color: #d32f2f !important; font-weight: 700; }'
                /* ligne en cours de saisie (fond jaune, texte force en noir) : prix gardé en rouge, plus sombre pour rester
                 * lisible sur le jaune */
                + '#gridpanelInventaireID .row-editing-active > .x-grid-cell.inv-cell-prix-vente > .x-grid-cell-inner { color: #b71c1c !important; }'
                /* 1g : pastille « Compté » */
                + '.inv-pastille-compte { display: inline-block; width: 18px; height: 18px; border-radius: 50%;'
                + ' background: #2e7d32; color: #fff; font-size: 12px; font-weight: 700; line-height: 18px; text-align: center; }'
                /* commentaire par ligne (13/12) */
                + '.inv-cell-commentaire .x-grid-cell-inner { padding: 0 2px; cursor: pointer; }'
                + '.inv-badge-commentaire { display: inline-block; width: 18px; height: 18px; line-height: 16px; border-radius: 9px;'
                + ' border: 1px solid #9aa4b2; color: #6b7685; font-weight: 700; font-size: 13px; text-align: center; opacity: .35; }'
                + '.x-grid-row-over .inv-badge-commentaire, .x-grid-row-focused .inv-badge-commentaire { opacity: 1; }'
                + '.inv-badge-commentaire.inv-badge-commentaire-plein { opacity: 1; background: #0B5CD5; border-color: #0B5CD5; color: #fff; font-size: 12px; }'
                /* cahier des charges du 13/12 : MAJ rapide de la reserve sur la ligne */
                + '.inv-cell-rappel .x-grid-cell-inner { color: #C75000 !important; font-size: 14px; font-weight: 700; }'
                + '.inv-cell-maj .x-grid-cell-inner { font-size: 12px; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; cursor: pointer; }'
                + '.inv-maj-bouton { display: inline-block; padding: 0 7px; border: 1px solid #b9c4d0; border-radius: 9px; color: #4a5868; background: #fff; cursor: pointer; font-size: 11px; line-height: 16px; }'
                + '.x-grid-row-over .inv-maj-bouton, .inv-maj-bouton:hover { border-color: #0B5CD5; color: #0B5CD5; }'
                + '.inv-maj-bouton.inv-maj-plein { padding: 0 5px; }'
                + '.inv-maj-texte { color: #1f3b63; font-weight: 600; }'
                + '.inv-ecart-nul { display: inline-block; min-width: 18px; padding: 0 5px; border-radius: 9px; background: #eef1f4; color: #4a5868; text-align: center; }'
                + '.inv-bulle-maj .inv-maj-machine { margin: 2px 0 6px; color: #4a5868; font-size: 12px; }'
                + '.inv-bulle-maj .inv-maj-champs { display: flex; gap: 8px; }'
                + '.inv-bulle-maj .inv-maj-champs label { flex: 1; font-size: 11px; color: #4a5868; }'
                + '.inv-bulle-maj .inv-maj-champs input { display: block; width: 100%; box-sizing: border-box; margin-top: 2px; font-size: 16px; font-weight: 700; text-align: right; }'
                + '.inv-bulle-maj .inv-maj-apercu { margin-top: 6px; font-size: 12px; min-height: 18px; }'
                + '.inv-bulle-maj .inv-maj-erreur { color: #b42318; }'
                + '.inv-bulle-commentaire { position: fixed; z-index: 30000; background: #fff; border: 1px solid #0B5CD5; border-radius: 6px;'
                + ' box-shadow: 0 6px 18px rgba(0,0,0,.18); padding: 8px 10px; font: 13px Arial, sans-serif; box-sizing: border-box; }'
                + '.inv-bulle-commentaire:before { content: ""; position: absolute; left: var(--fleche, 14px); width: 12px; height: 12px;'
                + ' background: #fff; border: 1px solid #0B5CD5; transform: rotate(45deg); }'
                + '.inv-bulle-dessous:before { top: -7px; border-right: 0; border-bottom: 0; }'
                + '.inv-bulle-dessus:before { bottom: -7px; border-left: 0; border-top: 0; }'
                + '.inv-bulle-titre { font-weight: 700; color: #0B3D91; margin-bottom: 6px; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }'
                + '.inv-bulle-commentaire input { width: 100%; box-sizing: border-box; font-size: 14px; padding: 5px 6px; border: 1px solid #b8c4d6; border-radius: 4px; }'
                + '.inv-bulle-commentaire input:focus { outline: 2px solid #0B5CD5; border-color: #0B5CD5; }'
                + '.inv-bulle-aide { color: #5b6573; font-size: 11px; margin-top: 5px; }'
                + '.inv-bulle-msg { color: #b3261e; font-weight: 700; font-size: 12px; margin-top: 3px; }'
                /* consultation d'un inventaire cloture */
                + '.inv-bandeau-consultation { display: inline-block; padding: 4px 10px; background: #e8f0fb; color: #0B3D91;'
                + ' font-weight: 700; border: 1px solid #b8c9e6; border-radius: 4px; white-space: normal; }'
                /* B2 : bulle d'ecart */
                + '.inv-ecart-bulle { display: inline-block; min-width: 18px; padding: 1px 9px; border-radius: 10px; font-weight: 700;'
                + ' text-align: center; line-height: 18px; }'
                + '.inv-ecart-surplus { background: #A8D44D; color: #1e3a05; }'
                + '.inv-ecart-manquant { background: #E36159; color: #fff; }'
                /* 1g : designation sur une seule ligne, « ... » si elle depasse la colonne elargie */
                + '#gridpanelInventaireID .inv-cell-designation .x-grid-cell-inner { white-space: nowrap; overflow: hidden;'
                + ' text-overflow: ellipsis; }'
                /* 1e : message « aucun ecart » */
                + '.inv-aucun-ecart { position: absolute; z-index: 30000; max-width: 460px; padding: 6px 10px; background: #e8f4fd;'
                + ' border: 1px solid #1565c0; border-radius: 4px; color: #0d3c61; font-size: 13px; font-weight: 600;'
                + ' box-shadow: 0 2px 6px rgba(0,0,0,.2); }', 'inv-travaux-css');
    },

    garderSaisie: function (field, reglage) {
        var editeur = field.ownerCt;
        if (editeur && editeur[reglage]) {
            editeur[reglage] = false;
            setTimeout(function () {
                editeur[reglage] = true;
            }, 0);
        }
    },

    afficherAlerteSeuil: function (field, ligne, valeur) {
        var me = this;
        me.retirerAlerteSeuil();
        if (!Ext.get('inv-alerte-seuil-css')) {
            Ext.util.CSS.createStyleSheet(
                    /* plus fort que le champ actif turquoise (#panelID .x-form-field:not(#...):focus, deux identifiants) :
                     * le :not(#inv-alerte) donne ici aussi deux identifiants, et la regle vient apres */
                    '#gridpanelInventaireID .inv-alerte-seuil input.x-form-field:not(#inv-alerte),'
                    + ' #gridpanelInventaireID .inv-alerte-seuil input.x-form-field:not(#inv-alerte):focus {'
                    + ' border: 2px solid #e07000 !important; background: #ffb74d !important; color: #4a2300 !important; animation: none !important; }'
                    + '.inv-alerte-seuil-msg { position: absolute; z-index: 30000; max-width: 460px; padding: 5px 9px;'
                    + ' background: #fff4e5; border: 1px solid #e07000; border-radius: 4px; color: #7a3d00; font-size: 13px;'
                    + ' font-weight: 600; box-shadow: 0 2px 6px rgba(0,0,0,.2); white-space: normal; }', 'inv-alerte-seuil-css');
        }
        field.alerteSeuil = {ligne: ligne, valeur: valeur, depuis: Date.now()};
        field.addCls('inv-alerte-seuil');
        var msg = Ext.getBody().createChild({
            tag: 'div',
            cls: 'inv-alerte-seuil-msg',
            html: Ext.String.htmlEncode('Quantité ' + valeur + ' au-dessus du seuil d\'alerte (' + KEY_MAX_VALUE_INVENTAIRE
                    + ') : Entrée pour confirmer, Échap pour corriger')
        });
        /* sous la cellule, ou au-dessus quand la ligne est en bas de la grille ou de l'ecran. Retour du 12/12 (point
         * 1i) : seul le bas de l'ecran etait pris en compte ; pour la derniere ligne de la page, l'alerte tombait sur
         * la barre de pagination et les boutons, hors de la grille, et pouvait etre cachee. Le bas utile est desormais
         * le bas visible de la grille. */
        msg.alignTo(field.el, 'tr-br', [0, 3]);
        var grille = Ext.getCmp('gridpanelInventaireID');
        var basVue = grille && grille.getView().getEl() ? grille.getView().getEl().getRegion().bottom : Ext.Element.getViewportHeight();
        var basUtile = Math.min(basVue, Ext.Element.getViewportHeight());
        if (msg.getY() + msg.getHeight() > basUtile) {
            msg.alignTo(field.el, 'br-tr', [0, -3]);
        }
        if (msg.getY() < 0) {
            msg.alignTo(field.el, 'tr-br', [0, 3]);
        }
        if (msg.getX() < 0) {
            msg.setX(2);
        }
        me.alerteSeuil = {champ: field, msg: msg};
        field.selectText();
    },

    retirerAlerteSeuil: function () {
        var a = this.alerteSeuil;
        if (!a) {
            return;
        }
        this.alerteSeuil = null;
        if (a.msg) {
            a.msg.remove();
        }
        if (a.champ && !a.champ.isDestroyed) {
            a.champ.alerteSeuil = null;
            a.champ.removeCls('inv-alerte-seuil');
        }
    },

    // Ajouter cette méthode à la classe
        /* Retour du 05/12 : F2 recherche article, F3 liste des emplacements (zone geographique), F4 impression de la
         * liste des ecarts, F6 check emplacement (F3 et F4 servaient avant a la recherche et au check). Les touches
         * sont affichees dans les champs et sur les boutons. La table des touches vit avec l'ecran : elle est retiree
         * a sa fermeture (sinon chaque ouverture en ajoutait une et F4 imprimait plusieurs fois). */
        addKeyMap: function() {
            var me = this;
            var actif = function () {
                /* rien quand une fenetre (check emplacement, message, import) est ouverte au-dessus de l'ecran */
                return !me.isDestroyed && me.isVisible(true) && Ext.ComponentQuery.query('window{isVisible()}').length === 0;
            };
            var touche = function (key, action) {
                return {
                    key: key,
                    defaultEventAction: 'stopEvent',
                    /* true : la touche garde son effet habituel du navigateur (ecran inactif) */
                    fn: function () {
                        if (actif()) {
                            action();
                            return false;
                        }
                        return true;
                    }
                };
            };
            var bouton = function (id) {
                var b = Ext.getCmp(id);
                return b && b.isVisible(true) && !b.isDisabled() ? b : null;
            };
            me.keyMap = new Ext.util.KeyMap({
                target: Ext.getBody(),
                binding: [touche(Ext.EventObject.F2, function () {
                        var searchField = Ext.getCmp('rechecher');
                        if (searchField) {
                            Ext.getCmp('lg_ZONE_GEO_ID').collapse();
                            searchField.focus(true, 100);
                        }
                    }), touche(Ext.EventObject.F3, function () {
                        /* retour du 12/12 (point 1a) : F3 place le curseur dans le champ emplacement et selectionne
                         * son texte, pour taper directement le nouvel emplacement ; la liste ne s'ouvre plus d'office
                         * (elle montrait tous les emplacements puis se vidait). Fleche bas ou la frappe l'ouvrent. */
                        var zone = Ext.getCmp('lg_ZONE_GEO_ID');
                        if (zone) {
                            if (zone.isExpanded) {
                                zone.collapse();
                            }
                            zone.focus();
                            zone.selectText();
                            Ext.defer(function () {
                                if (!zone.isDestroyed && document.activeElement === zone.inputEl.dom) {
                                    zone.selectText();
                                }
                            }, 30);
                        }
                    }), touche(Ext.EventObject.F4, function () {
                        if (bouton('btn_print_ecart')) {
                            me.onbtnprintecart();
                        }
                    }), touche(Ext.EventObject.F6, function () {
                        if (bouton('btn_check_emplacement')) {
                            me.onbtnCheckEmplacement();
                        }
                    })]
            });
            me.on('destroy', function () {
                me.retirerAlerteSeuil();
                if (me.keyMap) {
                    me.keyMap.destroy();
                    me.keyMap = null;
                }
            });
        },

    /* 'Check EMPLACEMENT' : liste des emplacements de l'inventaire courant
     * avec leur statut de comptage (Non fait / En cours / Termine), calcule
     * cote serveur sur les lignes bool_INVENTAIRE=true. Les emplacements sans
     * article dans l'inventaire ne sont pas listes. */
    onbtnCheckEmplacement: function () {
        var storeCheck = new Ext.data.Store({
            fields: ['str_CODE', 'str_LIBELLEE', 'int_TOTAL', 'int_TOUCHES', 'int_RESTANT', 'str_STATUT'],
            autoLoad: true,
            proxy: {
                type: 'ajax',
                url: '../webservices/stockmanagement/inventaire/ws_data_check_emplacement.jsp?lg_INVENTAIRE_ID=' + ref,
                reader: {
                    type: 'json',
                    root: 'results',
                    totalProperty: 'total'
                }
            }
        });
        var statutRenderer = function (v, m) {
            if (v === 'Terminé') {
                m.style = 'color:#1E7E34;font-weight:800;';
            } else if (v === 'En cours') {
                m.style = 'color:#B76E00;font-weight:800;';
            } else {
                m.style = 'color:#B02A37;font-weight:800;';
            }
            return v;
        };
        var win = new Ext.window.Window({
            title: 'Check emplacement — statut du comptage',
            width: 820,
            height: 560,
            layout: 'fit',
            modal: true,
            items: {
                xtype: 'grid',
                store: storeCheck,
                /* retour du 12/12 (point 2) : filtre sur le statut, avec le nombre d'emplacements de chaque statut ;
                 * les totaux du bas restent ceux de tout l'inventaire */
                tbar: [{xtype: 'tbtext', text: '<b>Statut :</b>'}].concat(Ext.Array.map(
                        [['', 'Tous'], ['Non fait', 'Non fait'], ['En cours', 'En cours'], ['Terminé', 'Terminé']],
                        function (s) {
                            return {
                                xtype: 'button', itemId: 'filtreStatut' + (s[0] ? s[0].replace(/[^A-Za-z]/g, '') : 'Tous'),
                                statut: s[0], libelle: s[1], text: s[1], enableToggle: true, toggleGroup: 'checkEmplacementStatut',
                                allowDepress: false, pressed: s[0] === '', cls: 'inv-filtre-statut',
                                toggleHandler: function (b, presse) {
                                    if (presse) {
                                        Me.filtrerCheckEmplacement(storeCheck, b.statut);
                                    }
                                }
                            };
                        })),
                viewConfig: {
                    emptyText: '<div style="margin:12px;font-size:13px;">Aucun emplacement pour ce statut</div>',
                    deferEmptyText: false
                },
                /* barre de totaux globaux (articles, comptes, restants, taux) */
                bbar: [
                    {
                        xtype: 'tbtext', itemId: 'totGlobal',
                        text: '<b>Total articles : 0</b>'
                    }, '-', {
                        xtype: 'tbtext', itemId: 'totComptes',
                        text: '<b style="color:#1E7E34;">Compt&eacute;s : 0</b>'
                    }, '-', {
                        xtype: 'tbtext', itemId: 'totRestants',
                        text: '<b style="color:#B02A37;">Restants : 0</b>'
                    }, '->', {
                        xtype: 'tbtext', itemId: 'totTaux',
                        text: '<b style="color:#0D6EFD;font-size:14px;">Avancement global : 0 %</b>'
                    }
                ],
                columns: [
                    {text: 'Code', dataIndex: 'str_CODE', flex: 0.5},
                    {text: 'Emplacement', dataIndex: 'str_LIBELLEE', flex: 1.2},
                    {text: 'Articles', dataIndex: 'int_TOTAL', flex: 0.5, align: 'right'},
                    {text: 'Comptés', dataIndex: 'int_TOUCHES', flex: 0.5, align: 'right'},
                    {text: 'Restants', dataIndex: 'int_RESTANT', flex: 0.5, align: 'right'},
                    {
                        /* pourcentage d'avancement du comptage = comptes / articles */
                        text: '% avancement',
                        dataIndex: 'int_TOUCHES',
                        flex: 0.6,
                        align: 'right',
                        renderer: function (v, m, rec) {
                            var total = rec.get('int_TOTAL') || 0;
                            var touches = rec.get('int_TOUCHES') || 0;
                            var pct = total > 0 ? (touches / total) * 100 : 0;
                            m.style = 'color:#0D6EFD;font-weight:800;';
                            return Ext.util.Format.number(pct, '0.0') + ' %';
                        }
                    },
                    {text: 'Statut', dataIndex: 'str_STATUT', flex: 0.7, renderer: statutRenderer},
                    {
                        /* coche verte = rien a faire ; icone liste = voir les
                         * produits non faits de l'emplacement */
                        text: 'D&eacute;tail', itemId: 'colRestantsDetail', dataIndex: 'int_RESTANT',
                        width: 60, align: 'center', sortable: false, menuDisabled: true,
                        renderer: function (v, m, rec) {
                            if ((rec.get('int_RESTANT') || 0) === 0) {
                                m.tdAttr = 'data-qtip="Emplacement termin&eacute; : rien &agrave; faire"';
                                return '<img src="resources/images/icons/fam/accept.png" alt="OK"/>';
                            }
                            m.tdAttr = 'data-qtip="Voir les produits non faits de cet emplacement"';
                            m.style = 'cursor:pointer;';
                            return '<img src="resources/images/icons/fam/application_view_list.png" alt="Voir"/>';
                        }
                    }
                ]
            },
            buttons: [{
                    text: 'Actualiser',
                    icon: 'resources/images/icons/fam/table_refresh.png',
                    handler: function () {
                        storeCheck.load();
                    }
                }, {
                    text: 'Imprimer',
                    icon: 'resources/images/icons/fam/printer.png',
                    handler: function () {
                        Me.printCheckEmplacement();
                    }
                }, {
                    text: 'Fermer',
                    handler: function () {
                        win.close();
                    }
                }]
        });
        /* clic sur la colonne Detail : sous-fenetre des produits non faits */
        win.down('grid').on('cellclick', function (view, td, cellIndex, rec) {
            var col = view.up('gridpanel').headerCt.getGridColumns()[cellIndex];
            if (!col || col.itemId !== 'colRestantsDetail') {
                return;
            }
            if ((rec.get('int_RESTANT') || 0) === 0) {
                return;
            }
            Me.showRestantsEmplacement(rec.get('str_CODE'), rec.get('str_LIBELLEE'), rec.get('int_RESTANT'));
        });
        /* calcule et affiche les totaux globaux a chaque chargement du store */
        storeCheck.on('load', function (store) {
            var total = 0, touches = 0, restant = 0;
            /* point 2 : nombres par statut sur tous les emplacements (meme quand un filtre est actif), puis le filtre
             * choisi est reapplique (bouton Actualiser) */
            var parStatut = {'': 0, 'Non fait': 0, 'En cours': 0, 'Terminé': 0};
            var tous = (store.snapshot || store.data).getRange();
            Ext.Array.each(tous, function (rec) {
                parStatut[''] += 1;
                parStatut[rec.get('str_STATUT')] = (parStatut[rec.get('str_STATUT')] || 0) + 1;
            });
            Ext.Array.each(win.query('button[toggleGroup=checkEmplacementStatut]'), function (b) {
                b.setText(b.libelle + ' (' + (parStatut[b.statut] || 0) + ')');
                if (b.pressed) {
                    Me.filtrerCheckEmplacement(store, b.statut);
                }
            });
            Ext.Array.each(tous, function (rec) {
                total += rec.get('int_TOTAL') || 0;
                touches += rec.get('int_TOUCHES') || 0;
                restant += rec.get('int_RESTANT') || 0;
            });
            var taux = total > 0 ? (touches / total) * 100 : 0;
            var fmt = function (n) {
                return Ext.util.Format.number(n, '0,000.');
            };
            win.down('#totGlobal').setText('<b>Total articles : ' + fmt(total) + '</b>');
            win.down('#totComptes').setText('<b style="color:#1E7E34;">Compt&eacute;s : ' + fmt(touches) + '</b>');
            win.down('#totRestants').setText('<b style="color:#B02A37;">Restants : ' + fmt(restant) + '</b>');
            win.down('#totTaux').setText('<b style="color:#0D6EFD;font-size:14px;">Avancement global : '
                    + Ext.util.Format.number(taux, '0.0') + ' %</b>');
        });
        win.show();
    },

    /* point 2 : n'affiche que les emplacements du statut choisi ('' : tous) */
    filtrerCheckEmplacement: function (store, statut) {
        if (statut) {
            store.clearFilter(true);
            store.filterBy(function (rec) {
                return rec.get('str_STATUT') === statut;
            });
        } else {
            /* « Tous » : un seul clearFilter, non silencieux, pour que la grille se redessine (un clearFilter(true)
             * avant vidait le filtre sans prevenir la grille, qui gardait les lignes filtrees) */
            store.clearFilter();
        }
    },

    /* Sous-fenetre lecture seule : produits non comptes d'un emplacement
     * (meme regle que la colonne Restants : dt_UPDATED IS NULL). Liste
     * complete sans pagination, tri par nom, scroll si necessaire. */
    showRestantsEmplacement: function (code, libelle, nbRestants) {
        var storeRestants = new Ext.data.Store({
            fields: ['str_CIP', 'str_NAME', 'int_PAF', 'int_PRICE'],
            autoLoad: true,
            proxy: {
                type: 'ajax',
                url: '../webservices/stockmanagement/inventaire/ws_data_check_emplacement_restants.jsp?'
                        + Ext.Object.toQueryString({lg_INVENTAIRE_ID: ref, str_CODE: code}),
                reader: {
                    type: 'json',
                    root: 'results',
                    totalProperty: 'total'
                }
            }
        });
        var winRestants = new Ext.window.Window({
            title: 'Produits non faits — ' + code + ' ' + libelle + ' (' + nbRestants + ')',
            width: 680,
            height: 480,
            layout: 'fit',
            modal: true,
            items: {
                xtype: 'grid',
                store: storeRestants,
                viewConfig: {
                    emptyText: '<div style="margin:12px;font-size:13px;">Aucun produit restant</div>'
                },
                columns: [
                    {text: 'Code', dataIndex: 'str_CIP', width: 110},
                    {text: 'Produit', dataIndex: 'str_NAME', flex: 1},
                    {
                        text: 'Prix achat', dataIndex: 'int_PAF', width: 95, align: 'right',
                        renderer: function (v) {
                            return Ext.util.Format.number(v, '0,000.');
                        }
                    },
                    {
                        text: 'Prix vente', dataIndex: 'int_PRICE', width: 95, align: 'right',
                        renderer: function (v) {
                            return Ext.util.Format.number(v, '0,000.');
                        }
                    }
                ]
            },
            buttons: [{
                    text: 'Fermer',
                    handler: function () {
                        winRestants.close();
                    }
                }]
        });
        winRestants.show();
    },

    /* impression PDF (Jasper) de la liste des emplacements et de leur statut */
    printCheckEmplacement: function () {
        window.open('../webservices/stockmanagement/inventaire/ws_generate_pdf_check_emplacement.jsp?lg_INVENTAIRE_ID=' + ref);
    },

    onbtnActualiserStock: function (button) {
        const progress = Ext.MessageBox.wait('Veuillez patienter . . .', 'En cours de traitement!');
        Ext.Ajax.request({
            method: 'GET',
            headers: {'Content-Type': 'application/json'},
            url: '../api/v1/inventaire/refreshStockLigneInventaire/' + ref,
            timeout: 18000000,
            success: function (response, options) {
                progress.hide();
                Ext.getCmp('gridpanelInventaireID').getStore().reload();
            },
            failure: function (response, options) {
                progress.hide();
                var o = Ext.JSON.decode(response.responseText, true) || {};
                Ext.Msg.alert("Message", o.errors ? Ext.String.htmlEncode(o.errors) : 'Erreur du serveur ' + response.status);
            }

        });
    }


});


