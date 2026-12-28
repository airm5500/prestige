/* plan du 24/12, point 4 : API REST a la place des JSP (noms propres a cet ecran : d'autres ecrans partagent les anciens) */
var url_grossiste_villes = '../api/v1/common/referentiel/villes';
var url_grossiste_types_reglement = '../api/v1/common/referentiel/types-reglement';
var url_services_rest_grossiste = '../api/v1/grossistes/'; // create / update en REST (memes regles metier)
var Oview;
var Omode;
var Me;
var ref;
var groupefournisseur;
Ext.define('testextjs.view.configmanagement.grossiste.action.add', {
    extend: 'Ext.window.Window',
    xtype: 'addgrossiste',
    id: 'addgrossisteID',
    requires: [
        'Ext.form.*',
        'Ext.window.Window',
        'testextjs.model.Grossiste',
        'testextjs.model.Ville',
        'testextjs.model.TypeReglement'
    ],
    config: {
        odatasource: '',
        parentview: '',
        mode: '',
        titre: ''
    },

    initComponent: function () {

        Oview = this.getParentview();
        Omode = this.getMode();
        Me = this;
        var itemsPerPage = 20;
        groupefournisseur = Ext.create('Ext.data.Store', {
            idProperty: 'id',
            fields:
                    [
                        {name: 'id',
                            type: 'number'

                        },

                        {name: 'libelle',
                            type: 'string'

                        }

                    ],
            autoLoad: false,
            pageSize: 9999,

            proxy: {
                type: 'ajax',
                url: '../api/v1/common/groupefournisseurs',
                reader: {
                    type: 'json',
                    root: 'data',
                    totalProperty: 'total'
                }

            }

        });

        var storeville = new Ext.data.Store({
            model: 'testextjs.model.Ville',
            /* listes sans barre de pages : tout est demande d'un coup */
            pageSize: 999,
            autoLoad: false,
            proxy: {
                type: 'ajax',
                url: url_grossiste_villes,
                reader: {
                    type: 'json',
                    root: 'results',
                    totalProperty: 'total'
                }
            }

        });

        var storetypereglement = new Ext.data.Store({
            model: 'testextjs.model.TypeReglement',
            pageSize: 999,
            autoLoad: true,
            proxy: {
                type: 'ajax',
                url: url_grossiste_types_reglement,
                reader: {
                    type: 'json',
                    root: 'results',
                    totalProperty: 'total'
                }
            }

        });


        var form = new Ext.form.Panel({
            bodyPadding: 10,
            layout: 'anchor',
            autoScroll: true, /* petits ecrans : la fiche defile au lieu d'etre coupee */
            fieldDefaults: {
                labelAlign: 'right',
                labelWidth: 160,
                msgTarget: 'side'
            },
            items: [{
                    xtype: 'fieldset',
                    title: 'Information Grossiste',
                    defaultType: 'textfield',
                    /* lignes etirees sur toute la largeur, hauteur selon le contenu (plus de colonne coupee a
                     * droite ni de grand blanc) */
                    layout: {type: 'vbox', align: 'stretch'},
                    anchor: '100%',
                    defaults: {
                        anchor: '100%'
                    },
                    items: [
                        {
                            xtype: 'container',
                            layout: 'hbox',
                            defaultType: 'textfield',
                            margin: '0 0 5 0',
                            items: [
                                {
                                    name: 'str_CODE',
                                    id: 'str_CODE',
                                    fieldLabel: 'Code',
                                    emptyText: 'Code',
                                    flex: 1,
                                    allowBlank: false
                                },
                                {
                                    name: 'str_LIBELLE',
                                    id: 'str_LIBELLE',
                                    fieldLabel: 'Nom',
                                    emptyText: 'Nom',
                                    flex: 1,
                                    allowBlank: false
                                },
                                {
                                    name: 'str_DESCRIPTION',
                                    id: 'str_DESCRIPTION',
                                    fieldLabel: 'Description',
                                    emptyText: 'Description',
                                    flex: 1,
                                    allowBlank: false
                                }

                            ]
                        },
                        {
                            xtype: 'container',
                            layout: 'hbox',
                            defaultType: 'textfield',
                            margin: '0 0 5 0',
                            items: [
                                {
                                    name: 'str_ADRESSE_RUE_1',
                                    id: 'str_ADRESSE_RUE_1',
                                    fieldLabel: 'Adresse 1',
                                    emptyText: 'Adresse 1',
                                    flex: 1,
                                    allowBlank: false
                                },
                                {
                                    name: 'str_ADRESSE_RUE_2',
                                    id: 'str_ADRESSE_RUE_2',
                                    fieldLabel: 'Adresse 2',
                                    emptyText: 'Adresse 2',
                                    flex: 1
                                            //allowBlank: false
                                },
                                {
                                    name: 'str_CODE_POSTAL',
                                    id: 'str_CODE_POSTAL',
                                    fieldLabel: 'Code Postal',
                                    emptyText: 'Code Postal',
                                    flex: 1
                                            //allowBlank: false
                                }
                            ]
                        },
                        {
                            xtype: 'container',
                            layout: 'hbox',
                            defaultType: 'textfield',
                            margin: '0 0 5 0',
                            items: [
                                {
                                    name: 'str_BUREAU_DISTRIBUTEUR',
                                    id: 'str_BUREAU_DISTRIBUTEUR',
                                    fieldLabel: 'Bureau distributeur',
                                    emptyText: 'Bureau distributeur',
                                    flex: 1
                                            // allowBlank: false
                                },
                                {
                                    name: 'str_MOBILE',
                                    id: 'str_MOBILE',
                                    fieldLabel: 'Mobile',
                                    emptyText: 'Mobile',
                                    maskRe: /[0-9.]/,
                                    flex: 1
                                            // allowBlank: false
                                },
                                {
                                    name: 'str_TELEPHONE',
                                    id: 'str_TELEPHONE',
                                    fieldLabel: 'Telephone',
                                    emptyText: 'Telephone',
                                    flex: 1,
                                    maskRe: /[0-9.]/,
                                    allowBlank: false
                                }
                            ]
                        },
                        {
                            xtype: 'container',
                            layout: 'hbox',
                            defaultType: 'textfield',
                            margin: '0 0 5 0',
                            items: [
                                {
                                    name: 'int_DELAI_REAPPROVISIONNEMENT',
                                    id: 'int_DELAI_REAPPROVISIONNEMENT',
                                    fieldLabel: 'Delai de reapprovisionnement',
                                    emptyText: 'Delai de reapprovisionnement',
                                    maskRe: /[0-9.]/,
                                    flex: 1,
                                    value: 1
                                },
                                {
                                    name: 'int_COEF_SECURITY',
                                    id: 'int_COEF_SECURITY',
                                    fieldLabel: 'Coefficient de securite',
                                    emptyText: 'Coefficient de securite',
                                    minValue: 15,
                                    maxValue: 30,
                                    maskRe: /[0-9.]/,
                                    flex: 1,
                                    value: 1
                                            // allowBlank: false
                                },
                                {
                                    name: 'int_DATE_BUTOIR_ARTICLE',
                                    id: 'int_DATE_BUTOIR_ARTICLE',
                                    fieldLabel: 'Date butoir',
                                    emptyText: 'Date butoire',
                                    flex: 1,
                                    maskRe: /[0-9.]/,
                                    minValue: 15,
                                    maxValue: 30,
                                    allowBlank: false
                                }
                            ]
                        },
                        {
                            xtype: 'container',
                            layout: 'hbox',
                            defaultType: 'textfield',
                            margin: '0 0 5 0',
                            items: [
                                {
                                    name: 'int_DELAI_REGLEMENT_AUTORISE',
                                    id: 'int_DELAI_REGLEMENT_AUTORISE',
                                    fieldLabel: 'Delai reglement',
                                    emptyText: 'Delai reglement',
                                    flex: 1,
                                    maskRe: /[0-9.]/
                                            // allowBlank: false
                                },
                                {
                                    name: 'dbl_CHIFFRE_DAFFAIRE',
                                    id: 'dbl_CHIFFRE_DAFFAIRE',
                                    fieldLabel: 'Chiffre d' + "'" + 'Affaire',
                                    emptyText: 'Chiffre d' + "'" + 'Affaire',
                                    flex: 1,
                                    hidden: true,
                                    value: 0,
                                    maskRe: /[0-9.]/

                                },

                                {
                                    xtype: 'combobox',
                                    fieldLabel: 'Type reglement',
                                    name: 'lg_TYPE_REGLEMENT_ID',
                                    id: 'lg_TYPE_REGLEMENT_ID',
                                    store: storetypereglement,
                                    valueField: 'lg_TYPE_REGLEMENT_ID',
                                    displayField: 'str_NAME',
                                    typeAhead: true,
                                    queryMode: 'remote',
                                    emptyText: 'Choisir une type de reglement...'

                                }
                            ]
                        },
                        {
                            xtype: 'container',
                            layout: 'hbox',
                            flex: 1,
                            defaultType: 'textfield',
                            margin: '0 0 10 0',
                            items: [
                                {
                                    xtype: 'combobox',
                                    fieldLabel: 'Ville',
                                    name: 'lg_VILLE_ID',
                                    id: 'lg_VILLE_ID',
                                    store: storeville,
                                    valueField: 'lg_VILLE_ID',
                                    displayField: 'STR_NAME',
                                    width: 400,
//                            typeAhead: true,
                                    queryMode: 'remote',
                                    emptyText: 'Choisir une ville...',
                                    allowBlank: false,
                                    editable: false //empeche la saisie dans le combo. "typeAhead" n'est pas utilisé lorsque "editable" est utilisé
                                },

                                {xtype: 'splitter'},
                                {
                                    xtype: 'combobox',
                                    fieldLabel: 'Groupe Grossiste',
                                    name: 'groupeId',
                                    id: 'groupeId',
                                    store: groupefournisseur,
                                    forceselection: true,
                                    pageSize: 999,
                                    valueField: 'id',
                                    displayField: 'libelle',
                                    typeAhead: true,
                                    flex: 1,
                                    width: 400,
                                    triggerAction: 'all',
                                    queryMode: 'remote',
                                    enableKeyEvents: true,
                                    emptyText: 'Choisir un groupe de grossiste...'

                                }

                            ]
                        }

                    ]
                },
                {
                    xtype: 'fieldset',
                    title: 'PharmaML',
                    itemId: 'cadrePharmaml',
                    layout: {type: 'vbox', align: 'stretch'},
                    anchor: '100%',
                    items: [
                        {
                            xtype: 'container',
                            layout: 'hbox',
                            defaultType: 'textfield',
                            margin: '0 0 5 0',
                            items: [
                                {
                                    name: 'str_URL_PHARMAML',
                                    id: 'str_URL_PHARMAML',
                                    fieldLabel: 'Lien PharmaML',
                                    emptyText: 'http://…',
                                    flex: 1
                                },
                                {
                                    /* Retours du 07/10 : adresse de secours (ex. DPCI : URL secondaire), essayee seulement
                                     * si l'adresse principale est injoignable */
                                    xtype: 'textfield', id: 'str_URL_PHARMAML_SECOURS', name: 'str_URL_PHARMAML_SECOURS',
                                    fieldLabel: 'Lien de secours', emptyText: 'http://… (facultatif)',
                                    flex: 1, maxLength: 255, disabled: Omode !== 'update',
                                    regex: /^(https?:\/\/\S+)?$/i,
                                    regexText: 'L\'adresse doit commencer par http:// ou https://',
                                    listeners: {
                                        afterrender: function (c) {
                                            Ext.create('Ext.tip.ToolTip', {target: c.getEl(), dismissDelay: 15000,
                                                html: 'Utilisée uniquement si le lien principal ne répond pas (connexion impossible ou adresse introuvable). '
                                                        + 'Jamais après une réponse du grossiste : une commande n\'est pas envoyée deux fois.'});
                                        }
                                    }
                                }
                            ]
                        },
                        {
                            xtype: 'container',
                            layout: 'hbox',
                            defaultType: 'textfield',
                            margin: '0 0 5 0',
                            items: [
                                {
                                    name: 'str_CODE_RECEPTEUR_PHARMA',
                                    id: 'str_CODE_RECEPTEUR_PHARMA',
                                    labelWidth: 120,
                                    fieldLabel: 'Code recepteur',
                                    emptyText: 'Code recepteur',
                                    flex: 1
                                },
                                {
                                    name: 'idrepartiteur',
                                    id: 'idrepartiteur',
                                    fieldLabel: 'Code agence', labelWidth: 120,
                                    emptyText: 'Id répartiteur',
                                    flex: 1
                                },
                                {
                                    name: 'str_ID_RECEPTEUR_PHARMA',
                                    id: 'str_ID_RECEPTEUR_PHARMA',
                                    labelWidth: 120,
                                    fieldLabel: 'Code Client',
                                    emptyText: 'Code Client',
                                    flex: 1
                                },
                                {
                                    name: 'str_OFFICINE_ID',
                                    id: 'str_OFFICINE_ID',
                                    labelWidth: 120,
                                    fieldLabel: 'Identifiant Officine',
                                    emptyText: 'Identifiant Officine',
                                    flex: 1
                                }
                            ]
                        },
                        {
                            xtype: 'container',
                            layout: 'hbox',
                            defaultType: 'textfield',
                            margin: '0 0 5 0',
                            items: [
                                {
                                    /* 08/10 : cle du grossiste (controle Content-PharmaML). Jamais renvoyee au navigateur :
                                     * vide = cle enregistree inchangee, saisie = remplacee. */
                                    xtype: 'textfield', inputType: 'password', id: 'str_CLE_RECEPTEUR', name: 'str_CLE_RECEPTEUR',
                                    fieldLabel: 'Clé', labelWidth: 120, flex: 1, maxLength: 10, enforceMaxLength: true,
                                    regex: /^[A-Za-z0-9]*$/, regexText: 'Lettres et chiffres seulement (10 au plus)',
                                    disabled: Omode !== 'update', emptyText: 'Aucune clé', autoComplete: false
                                },
                                {
                                    /* retours du 08/10 (4) : compare la cle saisie a celle enregistree (la cle n'est jamais renvoyee) */
                                    xtype: 'button', id: 'btnVerifierCle', text: 'Vérifier', margin: '0 8 0 4',
                                    tooltip: 'Compare la clé saisie à la clé enregistrée', disabled: Omode !== 'update',
                                    handler: function () {
                                        var c = Ext.getCmp('str_CLE_RECEPTEUR'), v = Ext.String.trim(c.getValue() || '');
                                        if (!v) {
                                            Ext.getCmp('etatCle').update('<span style="color:#b26a00">Saisissez la clé à vérifier.</span>');
                                            return;
                                        }
                                        Ext.getCmp('str_CLE_RECEPTEUR').up('window').etatCle(v);
                                    }
                                },
                                {
                                    /* Plan d'octobre 1.2 : version PharmaML (3.0.0.0 par defaut, 1.0.0.0 possible) */
                                    xtype: 'combobox', id: 'str_PHARMAML_VERSION_INFO', fieldLabel: 'Version info produit', flex: 1, editable: false,
                                    queryMode: 'local', displayField: 'v', valueField: 'v', value: '1.0.0.0',
                                    store: Ext.create('Ext.data.Store', {fields: ['v'], data: [{v: '1.0.0.0'}, {v: '3.0.0.0'}]}),
                                    disabled: Omode !== 'update',
                                    tooltip: 'Réglable après la création du grossiste'
                                },
                                {
                                    /* Plan d'octobre 1.2 : version PharmaML (3.0.0.0 par defaut, 1.0.0.0 possible) */
                                    xtype: 'combobox', id: 'str_PHARMAML_VERSION_CMDE', fieldLabel: 'Version commande', flex: 1, editable: false,
                                    queryMode: 'local', displayField: 'v', valueField: 'v', value: '1.0.0.0',
                                    store: Ext.create('Ext.data.Store', {fields: ['v'], data: [{v: '1.0.0.0'}, {v: '3.0.0.0'}]}),
                                    disabled: Omode !== 'update',
                                    tooltip: 'Réglable après la création du grossiste'
                                }
                            ]
                        },
                        {
                            /* retours du 08/10 (4) : etat de la cle enregistree (jamais sa valeur) */
                            xtype: 'component', id: 'etatCle', hidden: true, margin: '0 0 6 125',
                            style: 'font-size:12px', html: ''
                        },
                        {
                            xtype: 'container',
                            layout: 'hbox',
                            defaultType: 'textfield',
                            margin: '0 0 5 0',
                            items: [
                                {
                                    /* Retours du 08/10 : en-tete de controle Content-PharmaML regle par grossiste */
                                    xtype: 'combobox', id: 'str_PHARMAML_CONTROLE', fieldLabel: 'Contrôle PharmaML', flex: 1.6,
                                    editable: false, queryMode: 'local', displayField: 'l', valueField: 'v', value: '',
                                    disabled: Omode !== 'update',
                                    store: Ext.create('Ext.data.Store', {fields: ['v', 'l'], data: [
                                            {v: '', l: 'Réglage général'},
                                            {v: 'CSRP', l: 'Spécification CSRP (code client + clé)'},
                                            {v: 'AUCUN', l: 'Aucun (pas d\'en-tête)'},
                                            {v: 'HMAC_MD5', l: 'HMAC-MD5 de la clé'},
                                            {v: 'MD5_CLE_FIN', l: 'MD5 message + clé'},
                                            {v: 'MD5_CLE_DEBUT', l: 'MD5 clé + message'}]}),
                                    listeners: {
                                        afterrender: function (c) {
                                            Ext.create('Ext.tip.ToolTip', {target: c.getEl(), dismissDelay: 15000,
                                                html: 'En-tête de contrôle « Content-PharmaML » envoyé avec chaque message, calculé avec la clé de la fiche. '
                                                        + '« Spécification CSRP » : exigé par DPCI. « Aucun » : comme avant le 07/10. '
                                                        + 'Sans clé dans la fiche, aucun en-tête n\'est envoyé.'});
                                        }
                                    }
                                },
                                {
                                    /* 08/10 : interrogation de disponibilite coupee pour un grossiste qui la refuse */
                                    xtype: 'checkboxfield', id: 'int_PHARMAML_DISPO', boxLabel: 'Interroger la disponibilité',
                                    margin: '0 0 0 15', flex: 1, checked: true, inputValue: '1', uncheckedValue: '0',
                                    disabled: Omode !== 'update',
                                    listeners: {
                                        afterrender: function (c) {
                                            Ext.create('Ext.tip.ToolTip', {target: c.getEl(), dismissDelay: 15000,
                                                html: 'Décoché : le bouton « Vérifier la disponibilité » et la vérification par ligne '
                                                        + 'disparaissent pour ce grossiste (suggestion et commande). La commande PharmaML n\'est pas concernée.'});
                                        }
                                    }
                                },
                                {xtype: 'component', flex: 1}
                            ]
                        },
                        {
                            /* plan du 17/12, point 7 : la ligne de frais d'expedition de la facture (UBIPHARM : 9905512)
                             * n'est plus un produit a reconcilier ; son montant va dans le HT du bon */
                            xtype: 'container',
                            layout: 'hbox',
                            margin: '0 0 5 0',
                            items: [
                                {
                                    xtype: 'checkboxfield', id: 'bool_FRAIS_EXPEDITION', boxLabel: 'Ajout frais d\'expédition',
                                    flex: 1, inputValue: '1', uncheckedValue: '0', disabled: Omode !== 'update',
                                    listeners: {
                                        afterrender: function (c) {
                                            Ext.create('Ext.tip.ToolTip', {target: c.getEl(), dismissDelay: 15000,
                                                html: 'Coché : à l\'import d\'une facture de ce grossiste, la ligne dont le code est indiqué à côté '
                                                        + '(frais d\'expédition) n\'est ni un produit ni une ligne à réconcilier : son montant est ajouté '
                                                        + 'au montant HT du bon. Le prix d\'achat des produits ne change pas.'});
                                        }
                                    }
                                },
                                {
                                    xtype: 'textfield', id: 'str_CODE_FRAIS_EXPEDITION', fieldLabel: 'Code de la ligne de frais',
                                    labelWidth: 160, flex: 1.4, margin: '0 0 0 15', maxLength: 20, enforceMaxLength: true,
                                    value: '9905512', emptyText: '9905512', disabled: Omode !== 'update',
                                    regex: /^[A-Za-z0-9]{0,20}$/, regexText: 'Lettres et chiffres seulement'
                                },
                                {xtype: 'component', flex: 1}
                            ]
                        }
                    ]
                }]
        });
        if (Omode !== "update") {
            var combo = Ext.getCmp("lg_TYPE_REGLEMENT_ID");
            combo.getStore().on(
                    "load", function () {

                        var combostore = combo.getStore();
                        combostore.each(function (r, id) {
                            switch (r.get('lg_TYPE_REGLEMENT_ID')) {
                                case '1':
                                    combo.setValue(r.get('lg_TYPE_REGLEMENT_ID'));
                                    //L'id de ESPECE doit etre 1 ou remplacer la valeur 1 par l'id dans la bd
                                    break;
                            }

                        });

                    },
                    this,
                    {
                        single: true
                    }
            );
        }
        //Initialisation des valeur


        if (Omode === "update") {

            ref = this.getOdatasource().lg_GROSSISTE_ID;
            Ext.getCmp('str_LIBELLE').setValue(this.getOdatasource().str_LIBELLE);
            Ext.getCmp('str_DESCRIPTION').setValue(this.getOdatasource().str_DESCRIPTION);
            Ext.getCmp('str_ADRESSE_RUE_1').setValue(this.getOdatasource().str_ADRESSE_RUE_1);
            Ext.getCmp('str_ADRESSE_RUE_2').setValue(this.getOdatasource().str_ADRESSE_RUE_2);
            Ext.getCmp('str_CODE_POSTAL').setValue(this.getOdatasource().str_CODE_POSTAL);
            Ext.getCmp('str_BUREAU_DISTRIBUTEUR').setValue(this.getOdatasource().str_BUREAU_DISTRIBUTEUR);
            Ext.getCmp('str_MOBILE').setValue(this.getOdatasource().str_MOBILE);
            Ext.getCmp('str_TELEPHONE').setValue(this.getOdatasource().str_TELEPHONE);
            Ext.getCmp('int_DELAI_REGLEMENT_AUTORISE').setValue(this.getOdatasource().int_DELAI_REGLEMENT_AUTORISE);
            Ext.getCmp('dbl_CHIFFRE_DAFFAIRE').setValue(this.getOdatasource().dbl_CHIFFRE_DAFFAIRE);
            Ext.getCmp('lg_TYPE_REGLEMENT_ID').setValue(this.getOdatasource().lg_TYPE_REGLEMENT_ID);
            Ext.getCmp('str_CODE').setValue(this.getOdatasource().str_CODE);
            Ext.getCmp('lg_VILLE_ID').setValue(this.getOdatasource().lg_VILLE_ID);
            Ext.getCmp('int_DELAI_REAPPROVISIONNEMENT').setValue(this.getOdatasource().int_DELAI_REAPPROVISIONNEMENT);
            Ext.getCmp('int_COEF_SECURITY').setValue(this.getOdatasource().int_COEF_SECURITY);
            Ext.getCmp('int_DATE_BUTOIR_ARTICLE').setValue(this.getOdatasource().int_DATE_BUTOIR_ARTICLE);
            var groupeId = this.getOdatasource().groupeId;
            groupefournisseur.load({callback: function (records, operation, successful) {
                    Ext.each(records, function (item) {
                        let rec = item.data;
                        if (rec.id == groupeId) {
                            /* retours du 08/10 : « combobox » n'existait pas (erreur JavaScript) ; setValue affiche deja le libelle */
                            Ext.getCmp('groupeId').setValue(rec.id);
                            return false;
                        }
                    });

                }});
            Ext.getCmp('idrepartiteur').setValue(this.getOdatasource().idrepartiteur);
            Ext.getCmp('str_URL_PHARMAML').setValue(this.getOdatasource().str_URL_PHARMAML);
            Ext.getCmp('str_CODE_RECEPTEUR_PHARMA').setValue(this.getOdatasource().str_CODE_RECEPTEUR_PHARMA);
            Ext.getCmp('str_ID_RECEPTEUR_PHARMA').setValue(this.getOdatasource().str_ID_RECEPTEUR_PHARMA);
            Ext.getCmp('str_OFFICINE_ID').setValue(this.getOdatasource().str_OFFICINE_ID);
            Ext.getCmp('str_PHARMAML_VERSION_INFO').setValue(this.getOdatasource().str_PHARMAML_VERSION_INFO || '1.0.0.0');
            Ext.getCmp('str_PHARMAML_VERSION_CMDE').setValue(this.getOdatasource().str_PHARMAML_VERSION_CMDE || '1.0.0.0');
            Ext.getCmp('str_PHARMAML_CONTROLE').setValue(this.getOdatasource().str_PHARMAML_CONTROLE || '');
            Ext.getCmp('int_PHARMAML_DISPO').setValue(this.getOdatasource().int_PHARMAML_DISPO !== false);
            Ext.getCmp('bool_FRAIS_EXPEDITION').setValue(this.getOdatasource().bool_FRAIS_EXPEDITION === true);
            Ext.getCmp('str_CODE_FRAIS_EXPEDITION').setValue(this.getOdatasource().str_CODE_FRAIS_EXPEDITION || '9905512');
            var champCle = Ext.getCmp('str_CLE_RECEPTEUR');
            champCle.emptyText = this.getOdatasource().cle_definie ? 'Clé enregistrée (vide = inchangée)' : 'Aucune clé';
            champCle.applyEmptyText();
            Ext.getCmp('str_URL_PHARMAML_SECOURS').setValue(this.getOdatasource().str_URL_PHARMAML_SECOURS || '');

        }

        var win = new Ext.window.Window({
            autoShow: true,
            title: this.getTitre(),
            width: '80%',
            height: Math.min(460, Ext.getBody().getViewSize().height - 40),
            minWidth: 300,
            minHeight: 200,
            layout: 'fit',
            plain: true,
            items: form,
            buttons: [{
                    text: 'Enregistrer',
                    handler: this.onbtnsave
                }, {
                    text: 'Annuler',
                    handler: function () {
                        win.close();
                    }
                }]
        });
        /* plan du 08/11, point 2 : la fenetre prend la hauteur de son contenu (plus de bas coupe ni de defilement) */
        window.PrestigeAffichage.ajusterFenetreAuContenu(win, form);
        /* retours du 08/10 (4) : la fiche dit si la cle est enregistree, et si la cle saisie est la meme */
        win.etatCle = function (essai) {
            Ext.Ajax.request({
                url: '../api/v1/grossistes/pharmaml-cle', method: 'POST',
                params: {lg_GROSSISTE_ID: win.grossisteId, cle: essai || ''},
                success: function (r) {
                    var o = Ext.JSON.decode(r.responseText, true) || {}, el = Ext.getCmp('etatCle'), t;
                    if (!el || el.isDestroyed || !o.success) {
                        return;
                    }
                    t = o.definie ? '<span style="color:#17795f">&#10003; Clé enregistrée (' + o.longueur + ' caractère(s)).</span>'
                            : '<span style="color:#b42318">Aucune clé enregistrée.</span>';
                    if (essai) {
                        t += o.identique ? ' <b style="color:#17795f">La clé saisie est identique.</b>'
                                : ' <b style="color:#b42318">La clé saisie est différente' + (o.definie ? ' : « Enregistrer » la remplacera.' : '.') + '</b>';
                    } else if (o.definie) {
                        t += ' <span style="color:#6b7b8c">Pour la contrôler, saisissez-la puis « Vérifier ».</span>';
                    }
                    el.update(t);
                    el.show();
                }
            });
        };
        if (Omode === 'update') {
            win.grossisteId = this.getOdatasource().lg_GROSSISTE_ID;
            win.etatCle();
        }
    },
    onbtnsave: function (button) {


        var fenetre = button.up('window'),
                formulaire = fenetre.down('form');
        if (formulaire.isValid()) {
            var internal_url = "";
            if (Omode === "create") {
                internal_url = url_services_rest_grossiste + 'create';
            } else {
                internal_url = url_services_rest_grossiste + 'update';
            }
            if (Ext.getCmp('int_DATE_BUTOIR_ARTICLE').getValue() < 15) {
                Ext.MessageBox.alert('Date butoir à corriger', 'La « Date butoir » doit être de 15 ou plus. Vous avez saisi '
                        + Ext.getCmp('int_DATE_BUTOIR_ARTICLE').getValue() + '.');
                return;
            }

            testextjs.app.getController('App').ShowWaitingProcess();
            Ext.Ajax.request({
                url: internal_url,
                method: 'POST',
                params: {
                    lg_GROSSISTE_ID: (Omode === "update" ? ref : ""),
                    str_LIBELLE: Ext.getCmp('str_LIBELLE').getValue(),
                    str_DESCRIPTION: Ext.getCmp('str_DESCRIPTION').getValue(),
                    str_ADRESSE_RUE_1: Ext.getCmp('str_ADRESSE_RUE_1').getValue(),
                    str_ADRESSE_RUE_2: Ext.getCmp('str_ADRESSE_RUE_2').getValue(),
                    str_CODE_POSTAL: Ext.getCmp('str_CODE_POSTAL').getValue(),
                    str_BUREAU_DISTRIBUTEUR: Ext.getCmp('str_BUREAU_DISTRIBUTEUR').getValue(),
                    str_MOBILE: Ext.getCmp('str_MOBILE').getValue(),
                    str_TELEPHONE: Ext.getCmp('str_TELEPHONE').getValue(),
                    int_DELAI_REGLEMENT_AUTORISE: Ext.getCmp('int_DELAI_REGLEMENT_AUTORISE').getValue(),
                    dbl_CHIFFRE_DAFFAIRE: Ext.getCmp('dbl_CHIFFRE_DAFFAIRE').getValue(),
                    lg_TYPE_REGLEMENT_ID: Ext.getCmp('lg_TYPE_REGLEMENT_ID').getValue(),
                    str_CODE: Ext.getCmp('str_CODE').getValue(),
                    lg_VILLE_ID: Ext.getCmp('lg_VILLE_ID').getValue(),
                    int_DELAI_REAPPROVISIONNEMENT: Ext.getCmp('int_DELAI_REAPPROVISIONNEMENT').getValue(),
                    int_COEF_SECURITY: Ext.getCmp('int_COEF_SECURITY').getValue(),
                    int_DATE_BUTOIR_ARTICLE: Ext.getCmp('int_DATE_BUTOIR_ARTICLE').getValue(),
                    groupeId: Ext.getCmp('groupeId').getValue(),
                    idrepartiteur: Ext.getCmp('idrepartiteur').getValue(),
                    str_URL_PHARMAML: Ext.getCmp('str_URL_PHARMAML').getValue(),
                    str_CODE_RECEPTEUR_PHARMA: Ext.getCmp('str_CODE_RECEPTEUR_PHARMA').getValue(),
                    str_ID_RECEPTEUR_PHARMA: Ext.getCmp('str_ID_RECEPTEUR_PHARMA').getValue(),
                    str_OFFICINE_ID: Ext.getCmp('str_OFFICINE_ID').getValue()

                },
                success: function (response)
                {
             
                    testextjs.app.getController('App').StopWaitingProcess();
                    var object = Ext.JSON.decode(response.responseText, false);
                    if (object.success == "0") {
                        Ext.MessageBox.alert('Grossiste non enregistré', object.errors);
                        return;
                    } else {

                        if (Omode === "update") {
                            /* Versions PharmaML : enregistrees a part (la methode historique de modification reste intacte). */
                            Ext.Ajax.request({
                                url: url_services_rest_grossiste + 'pharmaml-version', method: 'POST',
                                params: {lg_GROSSISTE_ID: ref, versionInfo: Ext.getCmp('str_PHARMAML_VERSION_INFO').getValue(),
                                    versionCommande: Ext.getCmp('str_PHARMAML_VERSION_CMDE').getValue(),
                                    urlSecours: Ext.String.trim(Ext.getCmp('str_URL_PHARMAML_SECOURS').getValue() || ''),
                                    controle: Ext.getCmp('str_PHARMAML_CONTROLE').getValue() || '',
                                    disponibilite: Ext.getCmp('int_PHARMAML_DISPO').getValue() ? '1' : '0',
                                    cle: Ext.String.trim(Ext.getCmp('str_CLE_RECEPTEUR').getValue() || '')},
                                success: function (r) {
                                    var o = Ext.JSON.decode(r.responseText, true) || {};
                                    if (o.success === false && o.msg) {
                                        Ext.MessageBox.alert('PharmaML', o.msg);
                                    }
                                }
                            });
                            /* plan du 17/12, point 7 : frais d'expedition, enregistres a part */
                            Ext.Ajax.request({
                                url: url_services_rest_grossiste + 'frais-expedition', method: 'POST',
                                params: {lg_GROSSISTE_ID: ref, actif: Ext.getCmp('bool_FRAIS_EXPEDITION').getValue() ? '1' : '0',
                                    code: Ext.String.trim(Ext.getCmp('str_CODE_FRAIS_EXPEDITION').getValue() || '')},
                                success: function (r) {
                                    var o = Ext.JSON.decode(r.responseText, true) || {};
                                    if (o.success === false && o.msg && window.PrestigeToast) {
                                        PrestigeToast.afficher(o.msg, {niveau: 'erreur'});
                                    }
                                }
                            });
                        }
                        Ext.MessageBox.alert('Confirmation', object.errors);
                        fenetre.close();
                        Me_Workflow = Oview;
                        Me_Workflow.getStore().reload();
                    }
                    //Oview.getStore().reload();
                },
                failure: function (response)
                {
                    //alert("echec");
                    testextjs.app.getController('App').StopWaitingProcess();
                    var object = Ext.JSON.decode(response.responseText, false);
                    console.log("Bug " + response.responseText);
                    Ext.MessageBox.alert('Error Message', response.responseText);
                }
            });
        } else {
            /* retour du 28/12 : le message nomme les champs a corriger, dans l'ordre de l'ecran */
            var vides = [], fautifs = [];
            formulaire.getForm().getFields().each(function (c) {
                if (c.isValid()) {
                    return;
                }
                var nom = '« ' + Ext.String.trim(c.fieldLabel || c.name) + ' »', v = c.getRawValue ? c.getRawValue() : c.getValue();
                if (v === null || v === undefined || String(v).trim() === '') {
                    vides.push(nom);
                } else {
                    fautifs.push(nom + ' : ' + Ext.String.htmlEncode(c.getErrors().join(', ')));
                }
            });
            Ext.MessageBox.show({
                title: 'Champs à compléter',
                msg: (vides.length ? (vides.length > 1 ? 'Champs obligatoires vides : ' : 'Champ obligatoire vide : ') + vides.join(', ') + '.' : '')
                        + (vides.length && fautifs.length ? '<br>' : '') + (fautifs.length ? 'À corriger : ' + fautifs.join(' ; ') + '.' : ''),
                buttons: Ext.MessageBox.OK,
                icon: Ext.MessageBox.WARNING
            });
        }

    }
});