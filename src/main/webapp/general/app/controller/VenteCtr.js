
/* global Ext */

Ext.define('testextjs.controller.VenteCtr', {
    extend: 'Ext.app.Controller',

    /**
     * Remet totalement à zéro le champ de recherche produit (combo) :
     * - clearValue() seul peut laisser le rawValue affiché
     * - ici on force aussi setValue(null) + setRawValue('') + reset() + inputEl
     */
    resetProduitCombo: function (combo) {
        if (!combo) {
            return;
        }
        try {
            // Fermer la liste (évite ENTER en arrière-plan)
            if (combo.isExpanded) {
                combo.collapse();
            }
        } catch (e) {
        }
        try {
            // Deselect dans le picker
            if (combo.getPicker && combo.getPicker()) {
                const sm = combo.getPicker().getSelectionModel && combo.getPicker().getSelectionModel();
                if (sm && sm.deselectAll) {
                    sm.deselectAll();
                }
            }
        } catch (e) {
        }
        try {
            // Vider value + texte affiché
            combo.clearValue();
        } catch (e) {
        }
        try {
            combo.setValue(null);
        } catch (e) {
        }
        try {
            combo.setRawValue('');
        } catch (e) {
        }
        try {
            combo.reset();
        } catch (e) {
        }
        try {
            // Réinitialiser la dernière requête pour forcer une nouvelle recherche
            combo.lastQuery = null;
        } catch (e) {
        }
        try {
            // Enlever tout filtre restant sur le store (sinon la liste conserve l'ancien résultat)
            const st = combo.getStore && combo.getStore();
            if (st && st.clearFilter) {
                st.clearFilter(false);
            }
        } catch (e) {
        }
        try {
            if (combo.inputEl && combo.inputEl.dom) {
                combo.inputEl.dom.value = '';
            }
        } catch (e) {
        }
    },

    // === Protection saisie Montant reçu (anti-scanner + confirmation) ===
    antiBarcodeMaxDigits: 7, // > 5 chiffres => blocage (probable scan code-barres)
    confirmAtMaxDigits: true, // == 5 chiffres => demande confirmation
    suspectInputThreshold: 200000, // confirmation au clic "Terminer" si montant élevé

    maxChangeAllowed: 9500, // monnaie à rendre max avant alerte (anti scan)

    /* === Modes de règlement mobile money (cf. typeReglementSelectEvent) ===
     *
     * Cette liste vient de la BASE, plus du code (point 13). Les identifiants ci-dessous ne sont
     * qu'un repli, servant uniquement si le serveur ne répond pas : ils étaient auparavant COMPLÉTÉS
     * par la réponse du serveur au lieu d'être remplacés, si bien qu'un opérateur désactivé dans la
     * configuration - CELPAID et TRESORPAY le sont - restait reconnu par l'écran de vente. */
    mobileModeIds: ['7', '8', '9', '10', '19', '80', '70'],
    /* Vrai dès que le serveur a répondu : la liste n'est alors plus celle du code. */
    mobileModeIdsCharges: false,

    // === Types de reglement exigeant un client (cf. typeReglementSelectEvent) ===
    // Liste de repli : cheque (2), carte bancaire (3), differe (4) et virement (6), ceux qui
    // ouvraient deja le parcours client. Elle est remplacee au demarrage par le reglage de la base
    // (point 12), de sorte qu'un mode cree par l'officine - Wyzall, par exemple - se comporte comme
    // les autres sans toucher au code. Si l'appel echoue, on garde le comportement historique.
    clientRequisIds: ['2', '3', '4', '6'],

    chargerTypesClientRequis: function (suite) {
        const me = this;
        Ext.Ajax.request({
            method: 'GET',
            url: '../api/v1/type-reglements/client-requis',
            callback: function (opts, succes, response) {
                let json = {};
                try {
                    /* delai depasse ou liaison coupee : pas de texte, Ext.decode rend undefined (J30-4) */
                    json = Ext.decode(response.responseText, true) || {};
                } catch (e) {
                }
                if (json.success && Ext.isArray(json.data) && json.data.length) {
                    me.clientRequisIds = json.data.map(String);
                }
                if (Ext.isFunction(suite)) {
                    suite();
                }
            }
        });
    },

    /*
     * Ce mode de reglement demande-t-il un client ? Le mobile money reste reconnu par sa propre
     * liste : il porte d'autres comportements que le seul parcours client.
     */
    modeExigeClient: function (typeRegleId) {
        const id = String(typeRegleId);
        return this.clientRequisIds.indexOf(id) !== -1 || this.isMobileMode(id);
    },

    chargerModesMobileMoney: function (suite) {
        const me = this;
        Ext.Ajax.request({
            method: 'GET',
            url: '../api/v1/type-reglements/mobile-money',
            callback: function (opts, succes, response) {
                let json = {};
                try {
                    /* delai depasse ou liaison coupee : pas de texte, Ext.decode rend undefined (J30-4) */
                    json = Ext.decode(response.responseText, true) || {};
                } catch (e) {
                }
                /* La réponse REMPLACE la liste, elle ne s'y ajoute pas : c'est la configuration
                 * qui fait foi, y compris quand elle RETIRE un mode. Une réponse vide est refusée -
                 * elle signifierait qu'aucun mode mobile n'existe, ce qui priverait la vente de tout
                 * le comportement mobile ; dans ce cas on garde le repli. */
                if (json.success && Ext.isArray(json.data) && json.data.length) {
                    me.mobileModeIds = json.data.map(String);
                    me.mobileModeIdsCharges = true;
                }
                if (Ext.isFunction(suite)) {
                    suite();
                }
            }
        });
    },

    /* Modes dont le comportement est ecrit dans le code : comptant (1), cheque (2), carte (3),
     * differe (4) et virement (6). Tout le reste doit etre classe par la configuration. */
    MODES_CONNUS_DU_CODE: ['1', '2', '3', '4', '6'],

    /*
     * Ce mode est-il deja classe ? Un mode cree par l'officine pendant que la caisse est restee
     * ouverte - elles le restent toute la journee - est absent des deux listes chargees au
     * demarrage du controleur : il faut alors les relire avant de decider quoi que ce soit.
     */
    modeClasse: function (typeRegleId) {
        const id = String(typeRegleId);
        return this.MODES_CONNUS_DU_CODE.indexOf(id) !== -1
                || this.mobileModeIds.indexOf(id) !== -1
                || this.clientRequisIds.indexOf(id) !== -1;
    },

    /* Relit les deux classements et n'appelle la suite qu'une fois les DEUX reponses arrivees. */
    rafraichirClassementModes: function (suite) {
        const me = this;
        let restantes = 2;
        const fini = function () {
            restantes -= 1;
            if (restantes === 0 && Ext.isFunction(suite)) {
                suite();
            }
        };
        me.chargerModesMobileMoney(fini);
        me.chargerTypesClientRequis(fini);
    },
    models: [
        'testextjs.model.caisse.Nature',
        'testextjs.model.caisse.Reglement',
        'testextjs.model.caisse.TypeRemise',
        'testextjs.model.caisse.Remise',
        'testextjs.model.caisse.TypeVente',
        'testextjs.model.caisse.Produit',
        'testextjs.model.caisse.VenteItem',
        'testextjs.model.caisse.ClientLambda',
        'testextjs.model.caisse.ClientAssurance',
        'testextjs.model.caisse.AyantDroit',
        'testextjs.model.caisse.ClientTiersPayant',
        'testextjs.store.caisse.RechercheClientAss',
        'testextjs.model.caisse.MedecinModel'
    ],
    views: [
        'testextjs.view.vente.VenteView',
        'testextjs.view.vente.user.ClientLambda',
        'testextjs.view.vente.user.ClientGrid',
        'testextjs.view.vente.user.addClientAssurance',
        'testextjs.view.vente.user.AyantDroitGrid',
        'testextjs.view.vente.user.AddCarnet',
        'testextjs.view.vente.user.Medecin',
        'testextjs.view.vente.user.OrdonnanceParcours',
        'testextjs.view.vente.ReglementGrid',
        'testextjs.view.serviceclient.ordonnance.FenetreFicheClient'
    ],
    config: {
        current: null,
        netAmountToPay: null,
        client: null,
        canModifyPu: null,
        ayantDroit: null,
        categorie: null,
        venteSansBon: false,
        caisse: false,
        ancienTierspayant: null,
        toRecalculate: true,
        plafondVente: false,
        medecinId: null,
        showStock: false,
        checkUg: false,
        extraModeReglementId: null,
        ticketCaisse: true

    },
    refs: [

        {
            ref: 'preventeSearchField',
            selector: 'doventemanager #preventeSearchField'
        },
        {
            ref: 'preventeSearchBtn',
            selector: 'doventemanager #preventeSearchBtn'
        },

        {
            ref: 'doventemanager',
            selector: 'doventemanager'
        },
        {
            ref: 'clientLambda',
            selector: 'clientLambda'
        },
        {
            ref: 'medecin',
            selector: 'medecin'
        },
        {
            ref: 'reglementGrid',
            selector: 'reglementGrid'
        },

        {
            ref: 'addaddclientwindow',
            selector: 'addaddclientwindow'
        }, {
            ref: 'addCarnetwindow',
            selector: 'addCarnetwindow'
        },
        {
            ref: 'nomCarnetClient',
            selector: 'addCarnetwindow form textfield[name=strFIRSTNAME]'
        },
        {
            ref: 'clientCarnetForm',
            selector: 'addCarnetwindow [xtype=form]'
        },
        {
            ref: 'nomAssClient',
            selector: 'addaddclientwindow form textfield[name=strFIRSTNAME]'
        },
        {
            ref: 'nomLambdaClient',
            selector: 'clientLambda form textfield[name=strFIRSTNAME]'
        },

        {
            ref: 'clientAssuranceForm',
            selector: 'addaddclientwindow [xtype=form]'
        },
        {
            ref: 'tpComplementaireGrid',
            selector: 'addaddclientwindow [xtype=grid]'
        },
        {
            ref: 'btnAddClientAssurance',
            selector: 'addaddclientwindow #btnAddClientAssurance'
        },
        {
            ref: 'btnCancelAssClient',
            selector: 'addaddclientwindow #btnCancelAssClient'
        },
        {
            ref: 'btnAddClientCarnet',
            selector: 'addCarnetwindow #btnAddClientAssurance'
        },
        {
            ref: 'btnCancelCarnet',
            selector: 'addCarnetwindow #btnCancelAssClient'
        },
        {
            ref: 'clientLambdaform',
            selector: 'clientLambda form#clientLambdaform'
        },
        {
            ref: 'lambdaClientGrid',
            selector: 'clientLambda #lambdaClientGrid'
        },
        {
            ref: 'btnAjouterClientLambda',
            selector: 'clientLambda #lambdaClientGrid #btnAjouterClientLambda'
        },
        {
            ref: 'btnNewLambda',
            selector: 'clientLambda #btnNewLambda'
        },
        {
            ref: 'btnAddNewLambda',
            selector: 'clientLambda #btnAddNewLambda'
        },
        {
            ref: 'btnCancelLambda',
            selector: 'clientLambda form #btnCancelLambda'
        },
        {
            ref: 'queryClientLambda',
            selector: 'clientLambda [xtype=grid] #queryClientLambda'
        },
        {
            ref: 'btnRechercheLambda',
            selector: 'clientLambda [xtype=grid] #btnRechercheLambda'
        }
        , {
            ref: 'contenu',
            selector: 'doventemanager #contenu'
        },
        {
            ref: 'infosClientStandard',
            selector: 'doventemanager #contenu #infosClientStandard'
        },
        {
            ref: 'btnClientComptant',
            selector: 'doventemanager #contenu #btnClientComptant'
        },
        {
            ref: 'btnRetirerClientComptant',
            selector: 'doventemanager #contenu #btnRetirerClientComptant'
        },
        {
            ref: 'clientSearchTextField',
            selector: 'doventemanager #contenu #clientSearchTextField'
        },

        {
            ref: 'encaissement',
            selector: 'doventemanager #contenu #encaissement'
        },
        {
            ref: 'btnClosePrevente',
            selector: 'doventemanager #contenu #btnClosePrevente'
        }
        ,
        {
            ref: 'nomClient',
            selector: 'doventemanager #contenu #infosClientStandard #nomClient'
        }
        , {
            ref: 'prenomClient',
            selector: 'doventemanager #contenu #infosClientStandard #prenomClient'
        }
        , {
            ref: 'telephoneClient',
            selector: 'doventemanager #contenu #infosClientStandard #telephoneClient'
        },
        {
            ref: 'cbContainer',
            selector: 'doventemanager #contenu #cbContainer'
        },
        {
            ref: 'montantTp',
            selector: 'doventemanager #contenu #montantTp'
        },
        {
            ref: 'montantComptant',
            selector: 'doventemanager #contenu #montantComptant'
        },
        {
            ref: 'montantPartClient',
            selector: 'doventemanager #contenu #montantPartClient'
        },
        {
            ref: 'sansBon',
            selector: 'doventemanager #contenu #sansBon'
        },
        {
            ref: 'refCb',
            selector: 'doventemanager #contenu #cbContainer #refCb'
        },
        {
            ref: 'banque',
            selector: 'doventemanager #contenu #cbContainer #banque'
        },
        {
            ref: 'lieuxBanque',
            selector: 'doventemanager #contenu #cbContainer #lieuxBanque'
        },
        {
            ref: 'totalField',
            selector: 'doventemanager #contenu #totalField'
        },
        {
            ref: 'dernierMonnaie',
            selector: 'doventemanager #contenu #dernierMonnaie'
        },
        {
            ref: 'montantRecu',
            selector: 'doventemanager #contenu #montantRecu'
        },
        {
            ref: 'montantExtra',
            selector: 'doventemanager #contenu #montantExtra'
        },
        {
            ref: 'btnExtraMode',
            selector: 'doventemanager #contenu #btnExtraMode'
        },

        {
            ref: 'ventevno',
            selector: 'doventemanager #contenu ventevno'
        },
        {
            ref: 'ventevnoPaging',
            selector: 'doventemanager #contenu pagingtoolbar'
        },
        {
            ref: 'montantNet',
            selector: 'doventemanager #contenu #montantNet'
        },
        {
            ref: 'vnomontantRemise',
            selector: 'doventemanager #contenu [xtype=fieldset] [xtype=container] #montantRemise'
        }, {
            ref: 'monnaie',
            selector: 'doventemanager #contenu [xtype=fieldset] [xtype=container] #montantRemis'
        },

        {
            ref: 'vnotypeReglement',
            selector: 'doventemanager #contenu [xtype=fieldset] [xtype=container] #typeReglement'
        },
        {
            ref: 'vnotypeRemise',
            selector: 'doventemanager #contenu [xtype=container] #typeRemise'
        },
        {
            ref: 'vnoremise',
            selector: 'doventemanager #contenu [xtype=container] #remise'
        },
        {
            ref: 'vnoproduitCombo',
            selector: 'doventemanager #contenu [xtype=fieldcontainer] #produit'
        },
        {
            ref: 'vnoqtyField',
            selector: 'doventemanager #contenu [xtype=fieldcontainer] #qtyField'
        },
        {
            ref: 'vnoemplacementField',
            selector: 'doventemanager #contenu [xtype=container] #emplacementId'
        },
        {
            ref: 'peremptionProcheField',
            selector: 'doventemanager #peremptionProcheId'
        }
        , {
            ref: 'commentaire',
            selector: 'doventemanager #contenu #commentaire'
        },
        {
            ref: 'vnostockField',
            selector: 'doventemanager #contenu [xtype=container] #stockField'
        }, {
            ref: 'userCombo',
            selector: 'doventemanager #user'
        }, {
            ref: 'natureCombo',
            selector: 'doventemanager #nature'
        },
        {
            ref: 'typeVenteCombo',
            selector: 'doventemanager #typeVente'
        },
        {
            ref: 'vnonetBtn',
            selector: 'doventemanager #contenu [xtype=toolbar] #netBtn'
        },

        {
            ref: 'vnobtnCloture',
            selector: 'doventemanager #contenu [xtype=toolbar] #btnCloture'
        },
        {
            ref: 'vnobtnGoBack',
            selector: 'doventemanager #contenu [xtype=toolbar] #btnGoBack'
        },

        {
            ref: 'vnogrid',
            selector: 'doventemanager #contenu #gridContainer #venteGrid'
        },
        {
            ref: 'vnoactioncolumn',
            selector: 'doventemanager #contenu [xtype=gridpanel] [xtype=actioncolumn]'
        },
        {
            ref: 'queryField',
            selector: 'doventemanager #contenu #gridContainer [xtype=gridpanel] #query'
        },
        {
            ref: 'vnopagingtoolbar',
            selector: 'doventemanager #contenu #gridContainer gridpanel #pagingtoolbar'
        },
        {
            ref: 'detailGrid',
            selector: 'doventemanager #contenu [xtype=gridpanel]'
        },
        {
            ref: 'pagingtoolbar',
            selector: 'doventemanager #contenu [xtype=gridpanel] #pagingtoolbar'
        },
        {
            ref: 'typeReglement',
            selector: 'doventemanager #contenu #typeReglement'
        },
        {
            ref: 'clientSearchTextField',
            selector: 'doventemanager #contenu #clientSearchTextField'
        },
        {
            ref: 'assuranceClient',
            selector: 'assuranceClient'
        },
        {
            ref: 'addBtnClientAssurance',
            selector: 'assuranceClient #addBtnClientAssurance'
        },
        {
            ref: 'gridClientAss',
            selector: 'assuranceClient [xtype=gridpanel]'
        },
        {
            ref: 'queryClientAssurance',
            selector: 'assuranceClient #queryClientAssurance'
        },
        {
            ref: 'ayantdroitView',
            selector: 'ayantdroiGrid'
        },
        {
            ref: 'ayantdroiGrid',
            selector: 'ayantdroiGrid [xtype=gridpanel]'
        },
        {
            ref: 'tpContainer',
            selector: 'doventemanager #contenu #tpContainer'
        },
        {
            ref: 'tpContainerForm',
            selector: 'doventemanager #contenu #tpContainer [xtype=form]'
        },
        {
            ref: 'nomAssure',
            selector: 'doventemanager #contenu #nomAssure'

        },
        {
            ref: 'prenomAssure',
            selector: 'doventemanager #contenu #prenomAssure'

        },
        {
            ref: 'numAssure',
            selector: 'doventemanager #contenu #numAssure'

        },
        {
            ref: 'nomAyantDroit',
            selector: 'doventemanager #contenu #nomAyantDroit'

        },
        {
            ref: 'prenomAyantDroit',
            selector: 'doventemanager #contenu #prenomAyantDroit'

        },
        {
            ref: 'numAyantDroit',
            selector: 'doventemanager #contenu #numAyantDroit'

        },
        {
            ref: 'assureContainer',
            selector: 'doventemanager #contenu #assureContainer'
        },
        {
            ref: 'assureCmp',
            selector: 'doventemanager #contenu #assureCmp'
        },
        {
            ref: 'ayantDroyCmp',
            selector: 'doventemanager #contenu #ayantDroyCmp'
        },
        {
            ref: 'tiersvo',
            selector: 'addaddclientwindow #tiersvo'
        },
        {
            ref: 'carnetVo',
            selector: 'addCarnetwindow #carnetVo'
        },
        {
            ref: 'medecinGrid',
            selector: 'medecin #medecinGrid'
        },
        {
            ref: 'parcoursOrdonnance',
            selector: 'ordonnanceparcours'
        },
        {
            ref: 'nomMedecin',
            selector: 'medecin form textfield[name=nom]'
        },
        {
            ref: 'medecinform',
            selector: 'medecin form#medecinform'
        },
        {
            ref: 'btnAddNewMedecin',
            selector: 'medecin #btnAddNewMedecin'
        },
        {
            ref: 'btnRechercheMedecin',
            selector: 'medecin [xtype=grid] #btnRechercheMedecin'
        },
        {
            ref: 'queryMedecin',
            selector: 'medecin [xtype=grid] #queryMedecin'
        },
        {
            ref: 'btnNewMedecin',
            selector: 'medecin #btnNewMedecin'
        },
        {
            ref: 'btnCancelMedecin',
            selector: 'medecin #btnCancelMedecin'
        },

        {
            ref: 'btnCancelModeReglement',
            selector: 'reglementGrid #btnCancelModeReglement'
        }
        , {
            ref: 'preventeSearchWindow',
            selector: 'window[title="RÉSULTATS DE RECHERCHE DES PRÉVENTES"]'
        }
    ],
    init: function () {
        const me = this;
        /* point 4 du 10/12 (diagnostic) : dernier evenement de la grille de vente, relu par tracerSansTiersPayant */
        Ext.Ajax.on('requestcomplete', function (conn, response, options) {
            const url = options && typeof options.url === 'string' ? options.url : '';
            /* retour Codex n 3 : Devis emprunte les memes routes ; seul l'ecran de vente affiche compte */
            const vente = Ext.ComponentQuery.query('doventemanager')[0];
            if (!vente || vente.isDestroyed || !vente.isVisible(true)) {
                return;
            }
            if (/\/vente\/add\/(item|vno|assurance)(\?|$)/.test(url)) {
                me.dernierEvenementGrille = 'ajout';
            } else if (/\/vente\/remove\/vno\/item\//.test(url)) {
                me.dernierEvenementGrille = 'retrait';
            }
        });
        /* cahier du 24/11, point 2 : la vente ouverte sur cet ecran est signalee au serveur (saisie-vente.js) ; la
         * prevente n'est pas une saisie de caisse et n'est pas suivie */
        if (window.PrestigeSaisieVente) {
            window.PrestigeSaisieVente.suivre('vente', function () {
                const ecran = Ext.ComponentQuery.query('doventemanager')[0];
                if (!ecran || ecran.isDestroyed || !ecran.isVisible(true) || me.getCategorie() === 'PREVENTE') {
                    return null;
                }
                return me.current && me.current.lgPREENREGISTREMENTID ? me.current.lgPREENREGISTREMENTID : null;
            }, function () {
                const ecran = Ext.ComponentQuery.query('doventemanager')[0];
                return !!ecran && !ecran.isDestroyed && ecran.isVisible(true) && me.getCategorie() !== 'PREVENTE';
            }, function (id) {
                /* « Reprendre la vente interrompue » depuis le bandeau : le serveur a deja admis la reprise */
                me.loadExistantSale(id);
            });
            /* retour du 25/11, point 4 : vente ouverte prise au serveur (rappel par la fenetre ou par son numero) ->
             * le nombre du bouton « Ventes en attente » est relu, egal a la base */
            if (window.PrestigeSaisieVente.surPrise) {
                window.PrestigeSaisieVente.surPrise('vente', function () {
                    me.majNombreAttente();
                });
            }
            /* retours du 25/11 (1.3) : quitter l'ecran (menu, en-tete) avec une vente en cours -> meme fenetre que Retour */
            if (window.PrestigeSaisieVente.garder) {
                window.PrestigeSaisieVente.garder('vente', ['doventemanager'], function (continuer) {
                    return me.sortieEnCours(continuer);
                });
            }
        }
        /*
         * Retours du 10/10 (14) : bouton « Fiche client » visible des qu'un client (standard, carnet, assurance) est sur la
         * vente. Le client est pose ou retire a de nombreux endroits : la propriete le signale elle-meme au bouton.
         */
        let clientVente = me.client;
        Object.defineProperty(me, 'client', {
            configurable: true, enumerable: true,
            get: function () {
                return clientVente;
            },
            set: function (v) {
                clientVente = v;
                me.majBoutonFicheClient();
                me.majFideliteVente();
                me.majTicketsMonnaieVente();
            }
        });
        // Recalcul de la hauteur de la grille au redimensionnement de la
        // fenêtre (portable <-> écran externe). Bufferisé, sans effet hors
        // vente comptant plein écran.
        me._onWinResizeFill = Ext.Function.createBuffered(function () {
            me.refreshGridFill();
        }, 150);
        Ext.on('resize', me._onWinResizeFill);
        me.chargerModesMobileMoney();
        me.chargerTypesClientRequis();
        this.control(
                {

                    'doventemanager #preventeSearchBtn': {
                        click: this.onPreventeSearchClick
                    },
                    'doventemanager #preventeSearchField': {
                        specialkey: this.onPreventeFieldSpecialKey,
                        scanvente: this.onScanVente
                    },

                    'doventemanager': {
                        render: this.onReady,
                        /* retour du 05/12 : Entree, curseur perdu (PrestigeScanVente) */
                        curseurperdu: this.onCurseurPerdu
                    }, 'doventemanager #user': {
                        select: this.onUserSelect,
                        blur: this.verifierVendeur
                    },
                    'doventemanager #contenu [xtype=fieldcontainer] #qtyField': {
                        specialkey: this.onQtySpecialKey
                    },
                    'doventemanager #contenu #produitContainer [xtype=fieldcontainer] #produit': {
                        afterrender: this.produitCmpAfterRender,
                        select: this.produitSelect,
                        specialkey: this.onProduitSpecialKey
                    }
                    ,
                    'doventemanager #contenu #remise': {
                        select: this.updateRemise
                    },
                    'doventemanager #contenu [xtype=gridpanel] pagingtoolbar': {
                        beforechange: this.doBeforechangeVno
                    },
                    'doventemanager #contenu [xtype=gridpanel] #btnRecherche': {
                        click: this.refresh
                    },
                    'doventemanager #contenu [xtype=gridpanel] #query': {
                        specialkey: this.onSpecialSpecialKey,
                        keyup: this.onQueryFrappe
                    },
                    'doventemanager #contenu #montantRecu': {
                        change: this.montantRecuFrappe,
                        blur: this.montantRecuSansAttente,
                        specialkey: this.onMontantRecuVnoKey,
                        keydown: this.onMontantRecuToucheFonction,
                        focus: this.montantRecuFocus
                    },
                    'doventemanager #contenu #tmOuvrir': {
                        click: this.ouvrirTicketMonnaie
                    },
                    'doventemanager #contenu #tmRemis': {
                        change: this.majTicketMonnaie,
                        specialkey: this.onTicketMonnaieKey
                    },
                    'doventemanager #contenu #tmTout': {
                        click: this.toutConserverEnTicket
                    },
                    'doventemanager #contenu #tmAnnuler': {
                        click: this.annulerTicketMonnaie
                    },
                    'doventemanager #contenu #tmApprobBadge': {
                        specialkey: this.onTicketMonnaieKey
                    },
                    'doventemanager #contenu #tmApprobPin': {
                        specialkey: this.onTicketMonnaieKey
                    },
                    'doventemanager #contenu #btnExtraMode': {
                        click: this.onBtnExtraModeClick
                    },
                    'doventemanager #contenu #utiliserPoints': {
                        change: this.onUtiliserPointsChange
                    },
                    'doventemanager #contenu #utiliserTicketMonnaie': {
                        change: this.onUtiliserTicketMonnaieChange
                    },
                    'doventemanager #contenu #codesMobile textfield': {
                        change: this.onCodeMobileChange,
                        specialkey: this.onCodeMobileKey
                    },
                    'doventemanager #contenu #montantExtra': {
                        change: this.montantExtraChangeListener,
                        // Entree dans le champ du 2e mode : en especes + mobile elle
                        // confirme la part mobile et rend la main au montant recu ;
                        // en mobile + mobile elle garde son sens historique (cloture)
                        specialkey: this.onMontantExtraKey
                    },
                    'doventemanager #contenu [xtype=gridpanel] [xtype=actioncolumn]': {
                        click: this.removeItemVno
                    }, 'doventemanager #contenu #typeReglement': {
                        select: this.typeReglementSelectEvent,
                        /* La liste est relue a chaque ouverture du menu deroulant : le classement
                         * est ainsi a jour au moment ou l'utilisateur choisit, sans redemarrer
                         * l'application. La selection ne l'attend pas - elle a son propre garde-fou
                         * ci-dessus - ce qui evite tout blocage si le serveur tarde. */
                        expand: this.onTypeReglementExpand
                    },
                    'clientLambda #btnCancelLambda': {
                        click: this.onCancelClientLambda
                    },
                    'clientLambda #btnAddNewLambda': {
                        click: this.addClientForm
                    },

                    "clientLambda form textfield": {
                        specialkey: this.onClientLambdaSpecialKey
                    },
                    'clientLambda #btnNewLambda': {
                        click: this.registerNewClient
                    },
                    'clientLambda #btnRechercheLambda': {
                        click: this.queryClientLambda
                    },
                    'clientLambda #queryClientLambda': {
                        specialkey: this.onClientLambdaKey,
                        keyup: {fn: this.onQueryClientLambdaKeyUp, buffer: 350}

                    },
                    'doventemanager #contenu [xtype=gridpanel]': {
                        /* cas 2 du 03/11 : colonnes P.REF | TAUX interceptees AVANT onGridEdit (aucun update/item/vno) ;
                         * pour les autres colonnes, retour du 25/10 : quantite decimale refusee avant tout envoi */
                        beforeedit: this.onVenteGridBeforeEdit,
                        validateedit: this.onVenteGridValidateEdit,
                        edit: this.onGridEdit,
                        afterrender: this.onVenteGridAfterRender,
                        cellclick: this.onKitCellClick
                    },
                    'doventemanager #contenu [xtype=toolbar] #btnGoBack': {
                        click: this.goBack
                    },
                    'doventemanager #contenu [xtype=toolbar] #btnStandBy': {
                        click: this.putToStandBy
                    }, 'doventemanager #contenu [xtype=toolbar] #btnClosePrevente': {
                        click: this.closePrevente
                    },

                    'doventemanager #contenu [xtype=toolbar] #btnCloture': {
                        click: this.doCloture
                    },
                    'assuranceClient #btnCancelClient': {
                        click: this.onBtnCancelClient
                    },
                    'doventemanager #contenu #clientSearchTextField': {
                        specialkey: this.onClientSearchTextField
                    },
                    'doventemanager #contenu #btnClientComptant': {
                        click: this.onBtnClientComptantClick
                    },
                    'doventemanager #contenu #btnRetirerClientComptant': {
                        click: this.onBtnRetirerClientComptantClick
                    }
                    , 'assuranceClient #queryClientAssurance': {
                        specialkey: this.onQueryClientAssurance,
                        // buffer : une seule requete en fin de frappe, pas une par touche
                        keyup: {fn: this.onQueryClientAssuranceKeyUp, buffer: 350}
                    }, 'assuranceClient [xtype=gridpanel] actioncolumn': {
                        click: this.onBtnClientAssuranceClick
                    }, 'assuranceClient [xtype=gridpanel]': {
                        selectionchange: this.onGridRowSelect
                    },
                    'doventemanager #contenu #btnModifierInfo': {
                        click: this.onbtnModifierInfo
                    }, 'doventemanager #contenu #btnModifierAyant': {
                        click: this.onbtnModifierAyantDroitInfo
                    }

                    , 'addaddclientwindow #btnCancelAssClient': {
                        click: this.onBtnCancelAssClient
                    },
                    'addaddclientwindow [xtype=grid] actioncolumn': {
                        click: this.onRemoveTierspayantCompl
                    },
                    'addaddclientwindow #btnAddClientAssurance': {
                        click: this.onBtnAddClientAssuranceClick
                    },
                    'addaddclientwindow #associertps': {
                        click: this.onAssociertpsClick
                    }, 'ayantdroiGrid #addBtnAyantDroit': {
                        click: this.createAyantDroitForm
                    }, 'ayantdroiGrid #btnCancelBtnAyantDroit': {
                        click: this.onBtnCancelBtnAyantDroit
                    },
                    'ayantdroiGrid [xtype=gridpanel]': {
                        selectionchange: this.onAyantDroitGridRowSelect
                    },
                    'ayantdroiGrid [xtype=gridpanel] actioncolumn': {
                        click: this.onBtnClientAyantDroitClick
                    },
                    'doventemanager #typeVente': {
                        select: this.onTypeVenteSelect,
                        /* retour du 25/11, point 3 : vente rappelee (type pose sans selection) */
                        change: function () {
                            Ext.defer(this.majBoutonFicheClient, 1, this);
                        }
                    },
                    /* cas 1 du 03/11 : la colonne « C » n'existe que si KEY_LIGNE_COMPTANT_VO = 1 (créée par le
                     * contrôleur) ; ces écouteurs ne jouent donc jamais sans le paramètre */
                    'doventemanager #contenu #gridContainer #venteGrid #colComptant': {
                        beforecheckchange: this.onLigneComptantBeforeCheck,
                        checkchange: this.onLigneComptantCheck
                    }
                    , 'addCarnetwindow #btnCancelAssClient': {
                        click: this.onBtnCancelCarnet
                    },
                    'addCarnetwindow #btnAddClientAssurance': {
                        click: this.onBtnAddClientCarnteClick
                    }, 'doventemanager #contenu [xtype=toolbar] #netBtn': {
                        click: this.onNetBtnClick
                    },
                    'doventemanager #contenu [xtype=toolbar] #btnFicheClient': {
                        click: this.onFicheClientClick,
                        render: this.majBoutonFicheClient
                    },
                    'doventemanager #ficheClientAssure': {
                        click: this.onFicheClientClick,
                        render: this.majBoutonFicheClient
                    },

                    'medecin #btnCancelMedecin': {
                        click: this.closeMedecinWindow
                    },
                    'medecin #btnAddNewMedecin': {
                        click: this.addMedecinForm
                    },
                    'medecin #medecinGrid actioncolumn': {
                        click: this.btnAjouterMedecin
                    },
                    "medecin form textfield": {
                        specialkey: this.onMedecinSpecialKey
                    },
                    'medecin #btnNewMedecin': {
                        click: this.registerNewMedecin
                    },
                    'medecin #btnRechercheMedecin': {
                        click: this.queryMedecin
                    },
                    /* Parcours client + medecin d'une vente ordonnanciere (retour du 08/09). */
                    'ordonnanceparcours': {
                        clientChoisi: this.parcoursClientChoisi,
                        medecinChoisi: this.parcoursMedecinChoisi
                    },
                    'ordonnanceparcours #rechercheClient': {
                        keyup: this.parcoursRechercheClient,
                        specialkey: this.parcoursRechercheClient
                    },
                    'ordonnanceparcours #btnRechercherClient': {
                        click: this.parcoursRechercheClient
                    },
                    'ordonnanceparcours #btnNouveauClient': {
                        click: function () {
                            this.getParcoursOrdonnance().basculerFormulaire('client', true);
                        }
                    },
                    'ordonnanceparcours #btnRetourListeClients': {
                        click: function () {
                            this.getParcoursOrdonnance().basculerFormulaire('client', false);
                        }
                    },
                    'ordonnanceparcours #btnEnregistrerClient': {
                        click: this.parcoursEnregistrerClient
                    },
                    'ordonnanceparcours #formulaireClient textfield': {
                        specialkey: function (champ, e) {
                            if (e.getKey() === e.ENTER) {
                                this.parcoursEnregistrerClient();
                            }
                        }
                    },
                    'ordonnanceparcours #rechercheMedecin': {
                        keyup: this.parcoursRechercheMedecin,
                        specialkey: this.parcoursRechercheMedecin
                    },
                    'ordonnanceparcours #btnRechercherMedecin': {
                        click: this.parcoursRechercheMedecin
                    },
                    'ordonnanceparcours #btnNouveauMedecin': {
                        click: function () {
                            this.getParcoursOrdonnance().basculerFormulaire('medecin', true);
                        }
                    },
                    'ordonnanceparcours #btnRetourListeMedecins': {
                        click: function () {
                            this.getParcoursOrdonnance().basculerFormulaire('medecin', false);
                        }
                    },
                    'ordonnanceparcours #btnEnregistrerMedecin': {
                        click: this.parcoursEnregistrerMedecin
                    },
                    'ordonnanceparcours #formulaireMedecin textfield': {
                        specialkey: function (champ, e) {
                            if (e.getKey() === e.ENTER) {
                                this.parcoursEnregistrerMedecin();
                            }
                        }
                    },
                    'ordonnanceparcours #btnSuivant': {
                        click: function () {
                            this.getParcoursOrdonnance().allerAuVolet(1);
                        }
                    },
                    'ordonnanceparcours #btnRetour': {
                        click: function () {
                            this.getParcoursOrdonnance().allerAuVolet(0);
                        }
                    },
                    'ordonnanceparcours #btnAnnuler': {
                        click: function () {
                            this.getParcoursOrdonnance().close();
                        }
                    },
                    'medecin #queryMedecin': {
                        specialkey: this.onMedecinKey,
                        // « specialkey » ne voit pas les lettres : c'est « keyup » qui porte la
                        // recherche automatique des deux caracteres.
                        keyup: this.onMedecinKey
                    }, 'reglementGrid [xtype=gridpanel]': {
                        selectionchange: this.onModeReglementGridRowSelect
                    },
                    'reglementGrid [xtype=gridpanel] actioncolumn': {
                        click: this.onBtnModeReglementClick
                    },
                    'reglementGrid #btnCancelModeReglement': {
                        click: this.onBtnCancelModeReglement
                    },
                    'clientLambda #lambdaClientGrid actioncolumn': {
                        click: this.btnAjouterClientLambda
                    }

                });
    },

    onReady: function (view) {
        const me = this;
        me.markVenteContentPanel(true, view);
        me.goToVenteView();
        me.cheickCaisse();
        me.checkModificationPrixU();
        me.checkShowStock();
        me.oncheckUg();
        me.checkSansBon();
        me.checkParamImpressionTicketCaisse();
        me.checkParamLectureGs1();
        me.checkParamPrixRefCaisse();
        me.checkParamLigneComptant();
        me.checkParamTicketMonnaie();
        me.lireParamCodeMobile();
        if (window.PrestigeAccesRapides) {
            window.PrestigeAccesRapides.monter(view);
        }
        me.checkParamEffetChargement();
        me.verifierClotureEnSuspens();

    },
    /*
     * Marque le panneau central quand l'écran de vente est actif : la classe
     * vp-vente-mode neutralise (en CSS) la photo de fond du thème UNIQUEMENT
     * ici. Retirée au destroy de la vue pour que les autres écrans gardent
     * leur fond décoratif (pas de régression globale).
     */
    markVenteContentPanel: function (active, view) {
        const cp = Ext.getCmp('content-panel');
        if (cp && cp.getEl()) {
            cp.getEl()[active ? 'addCls' : 'removeCls']('vp-vente-mode');
        }
        if (active && view && view.on) {
            view.on('destroy', function () {
                const p = Ext.getCmp('content-panel');
                if (p && p.getEl()) {
                    p.getEl().removeCls('vp-vente-mode');
                }
            }, null, {single: true});
        }
    },
    /*
     * Relit l'etat de la caisse. Appele a l'ouverture de l'ecran, et de nouveau apres une ouverture
     * de caisse faite depuis la vente : sans cette relecture l'ecran garderait « caisse fermee » en
     * memoire et reposerait la meme question au clic suivant.
     *
     * @param suite fonction appelee avec l'etat relu, pour reprendre ce qui avait ete interrompu.
     */
    cheickCaisse: function (suite) {
        const me = this;
        Ext.Ajax.request({
            method: 'GET',
            url: '../api/v1/vente/cheick-caisse',
            success: function (response, options) {
                const result = Ext.JSON.decode(response.responseText, true);
                if (result.success) {
                    me.caisse = result.data;
                }
                if (Ext.isFunction(suite)) {
                    suite(me.getCaisse());
                }
            },
            failure: function () {
                // On ne bloque pas la suite sur un echec de relecture : l'appelant decidera.
                if (Ext.isFunction(suite)) {
                    suite(me.getCaisse());
                }
            }

        });
    },
    /* gels du 11/12 : une seule mise en page pour tout le geste (voir enUneMiseEnPage) */
    hideAssureContainer: function () {
        return this.enUneMiseEnPage(this.hideAssureContainerCore, arguments);
    },
    hideAssureContainerCore: function () {
        const me = this;
        let assureContainer = me.getAssureContainer(),
                ayantDroyCmp = me.getAyantDroyCmp(), montantTp = me.getMontantTp(), sansBon = me.getSansBon();
        if (assureContainer.isVisible()) {
            me.client = null;
            me.ayantDroit = null;
            me.updateAssurerResetCmp();
            if (ayantDroyCmp.isVisible()) {
                me.updateAyantDroitResetCmp();
            }
            assureContainer.hide();
        }
        montantTp.setValue(0);
        sansBon.setValue(false);
        montantTp.hide();
        me.afficherDetailTp(null);
        sansBon.hide();
        me.masquerRailComptant();
        me.rafraichirColonneComptant('1');
        me.setGridFillHeight(true);
        // Retour au comptant : le bouton « associer un client » redevient
        // disponible si le reglement est en especes
        me.refreshBtnClientComptant();
        me.rafraichirColonnesReferenceTp();
    },
    /* Comptant : la grille s'étire jusqu'au bas du panneau (plein écran, pour
     * occuper toute la hauteur quel que soit l'écran). En assurance/carnet le
     * bandeau assuré occupe la place : la grille repasse à 250. */
    setGridFillHeight: function (fill) {
        const me = this, grid = me.getVnogrid && me.getVnogrid();
        if (!grid) {
            return;
        }
        me._gridFillMode = !!fill;
        if (!fill) {
            grid.minHeight = 250;
            grid.updateLayout();
            return;
        }
        if (me._remiseAZeroEnCours) {
            return; // mises en page suspendues : l'ecran n'est pas encore pose, resetAll ajuste la grille a la fin
        }
        if (me._miseEnPageGroupee) {
            me._ajusterGrilleApres = true; // idem : enUneMiseEnPage ajuste la grille une fois l'ecran pose
            return;
        }
        me.fitGridToPanel(grid);
    },
    /*
     * Gels du 11/12 (sondes de moaye et de capitale) : en vente assurance, chaque geste (type de vente, choix du client,
     * relecture d'une vente) montrait, cachait et remplissait les blocs un par un, et chaque changement relancait une
     * mise en page de tout l'ecran (15 a 22 par geste, 0,3 a 0,7 s). Le geste est joue mises en page suspendues, puis
     * l'ecran est mis en page une fois, comme resetAll ; la hauteur de la grille (comptant) est mesuree ensuite, sur
     * l'ecran pose. Les appels imbriques ne font qu'une mise en page, a la sortie du plus externe.
     */
    enUneMiseEnPage: function (fn, args) {
        const me = this;
        me._miseEnPageGroupee = (me._miseEnPageGroupee || 0) + 1;
        Ext.suspendLayouts();
        try {
            return fn.apply(me, args || []);
        } finally {
            me._miseEnPageGroupee--;
            try {
                Ext.resumeLayouts(true);
            } finally {
                me.jouerSuitesApresMiseEnPage();
            }
            if (!me._miseEnPageGroupee && me._ajusterGrilleApres) {
                me._ajusterGrilleApres = false;
                const grid = me._gridFillMode && me.getVnogrid && me.getVnogrid();
                if (grid) {
                    if (Ext.AbstractComponent.layoutSuspendCount) {
                        // un appelant tient encore les mises en page : mesurer une fois l'ecran pose
                        Ext.defer(me.fitGridToPanel, 1, me, [grid]);
                    } else {
                        me.fitGridToPanel(grid);
                    }
                }
            }
        }
    },
    /*
     * Retour de Codex (12/12, 3e passe) : dans la reponse d'un ajout jouee en une seule mise en page, la file des scans
     * en attente (finCreationVente, finAjout) ne repart qu'apres cette mise en page ; une boite « Produit non ajoute »
     * est ainsi affichee avant l'envoi du scan suivant, comme avant le groupement. Hors groupement : tout de suite.
     */
    /*
     * Suites reportees (apresMiseEnPage), dans leur ordre, a la sortie du plus externe. Retour de Codex (4e passe) : jouees
     * meme si la reprise des mises en page leve une exception, et une suite qui echoue n'arrete pas les suivantes (son
     * erreur est relancee a part, pour rester visible) ; sinon la file des scans restait bloquee.
     */
    jouerSuitesApresMiseEnPage: function () {
        const me = this;
        while (!me._miseEnPageGroupee && me._apresGroupe && me._apresGroupe.length) {
            const suite = me._apresGroupe.shift();
            try {
                suite.fn.apply(me, suite.args || []);
            } catch (e) {
                Ext.defer(function () {
                    throw e;
                }, 1);
            }
        }
    },
    apresMiseEnPage: function (fn, args) {
        const me = this;
        if (!me._miseEnPageGroupee) {
            return fn.apply(me, args || []);
        }
        (me._apresGroupe = me._apresGroupe || []).push({fn: fn, args: args});
    },
    /* Ajuste la hauteur de la grille pour que le bas de l'écran de vente
     * s'aligne juste au-dessus de la zone visible du panneau central : pas de
     * barre de défilement (sinon elle rogne le bouton VENTES EN ATTENTE et les
     * bords), et l'espace est occupé jusqu'en bas.
     *
     * spare = (bas de la zone visible) - (bas réel de l'écran vente). On ajoute
     * spare - RESERVE à la hauteur courante de la grille : si l'écran est trop
     * petit (spare < 0) la grille RÉTRÉCIT (plus de scrollbar) ; s'il reste de
     * la place la grille GRANDIT. getViewRegion exclut la scrollbar → calcul
     * stable. Plancher 250 (comme l'assurance). Idempotent (converge). */
    fitGridToPanel: function (grid) {
        const me = this, FLOOR = 250, RESERVE = 10;
        try {
            const cp = Ext.getCmp('content-panel');
            const view = me.getDoventemanager && me.getDoventemanager();
            if (!cp || !cp.body || !grid.rendered || !view || !view.getEl()) {
                return;
            }
            // On aligne le bas de l'écran vente juste au-dessus de la zone
            // visible : la grille GRANDIT s'il reste de la place (grand écran),
            // RÉTRÉCIT vers 250 si l'écran est petit. getViewRegion exclut la
            // scrollbar → calcul stable, idempotent.
            const bviewBottom = cp.body.getViewRegion().bottom;
            const shellBottom = view.getEl().getRegion().bottom;
            const target = grid.getHeight() + (bviewBottom - shellBottom) - RESERVE;
            const next = Math.max(FLOOR, Math.round(target));
            if (Math.abs(next - grid.minHeight) > 1) {
                grid.minHeight = next;
                grid.updateLayout();
            }
        } catch (e) {
        }
    },
    /* À l'affichage de la grille (vente comptant par défaut) : on l'étire pour
     * remplir la hauteur. Différé pour laisser le layout se poser. */
    onVenteGridAfterRender: function (grid) {
        const me = this;
        // cas 2 du 03/11 : les colonnes de reference suivent les lignes chargees (tiers-payants de la vente) ;
        // sans le parametre, l'ecouteur rend la main aussitot
        if (grid && grid.getStore) {
            grid.mon(grid.getStore(), 'datachanged', me.rafraichirColonnesReferenceTp, me);
        }
        // cas 1 du 03/11 : la colonne « C » suit la grille (rien sans le paramètre)
        me.rafraichirColonneComptant();
        // deux passes : la 1re peut faire (dis)paraître la scrollbar, la 2nde
        // stabilise (le calcul est idempotent, il converge)
        Ext.defer(function () {
            if (me.getSafeComboValue('getTypeVenteCombo', '1') === '1') {
                me.setGridFillHeight(true);
                Ext.defer(function () {
                    if (me._gridFillMode) {
                        me.fitGridToPanel(me.getVnogrid());
                    }
                }, 80);
            }
        }, 60);
    },
    /* Recalcul de la hauteur de la grille au redimensionnement de la fenêtre
     * (passage portable <-> écran externe, maximisation). Ne fait rien hors du
     * mode plein écran comptant. */
    refreshGridFill: function () {
        const me = this, grid = me.getVnogrid && me.getVnogrid();
        if (!me._gridFillMode || !grid || !grid.rendered) {
            return;
        }
        me.fitGridToPanel(grid);
    },
    /* gels du 11/12 : une seule mise en page pour tout le geste (voir enUneMiseEnPage) */
    showAssureContainer: function (typevente) {
        return this.enUneMiseEnPage(this.showAssureContainerCore, arguments);
    },
    showAssureContainerCore: function (typevente) {
        const me = this;
        let assureContainer = me.getAssureContainer(), ayantDroyCmp = me.getAyantDroyCmp(),
                montantTp = me.getMontantTp();
        montantTp.show();
        // Assurance/carnet : le client est porté par la vente, pas par ce bouton
        // (on ne lit pas la combo type de vente : elle peut etre encore en cours
        // de repositionnement au rappel d'une vente — le parametre fait foi)
        me.getBtnClientComptant() && me.getBtnClientComptant().hide();
        // "Vente sans bon" retiré de l'écran (le paramètre reste à false)
        me.setGridFillHeight(false);
        me.appliquerLibellesTiersPayant(typevente);
        me.updateAssurerResetCmp();
        me.updateAyantDroitResetCmp();
        if (typevente === "2") {
            if (!assureContainer.isVisible()) {
                assureContainer.show();
            }
            if (!ayantDroyCmp.isVisible()) {
                ayantDroyCmp.show();
            }
        } else if (typevente === "3") {
            if (!assureContainer.isVisible()) {
                assureContainer.show();
            }
            if (ayantDroyCmp.isVisible()) {
                ayantDroyCmp.hide();
            }
        }
        me.rafraichirColonnesReferenceTp();
        me.rafraichirColonneComptant(typevente);
    },
    /**
     * Demande du 14/11 : texte du bouton « Au comptant » quand il retire le client d'une vente assurance ou carnet en
     * cours (premier clic) ; rien sinon (le choix s'applique tout de suite, comme avant).
     */
    confirmationTypeVente: function (valeur, courant) {
        const me = this;
        /* image du 14/11 : sans client sur la vente, rien a retirer : pas de question, la bascule est immediate */
        if (valeur === '1' && (courant === '2' || courant === '3') && me.getCurrent() && me.getClient()) {
            return 'Au comptant : retirer le client ?';
        }
        return null;
    },

    /* vente passee au comptant par le serveur : plus aucune donnee du client ni de ses tiers-payants a l'ecran */
    viderDonneesAssurance: function () {
        const me = this;
        me.client = null;
        me.ayantDroit = null;
        me.getTpContainerForm().removeAll();
        me.updateAssurerResetCmp();
        me.updateAyantDroitResetCmp();
        me.restetRemiseCmb(null);
        me.hideAssureContainer();
        me.getMontantRecu().enable();
        me.getMontantRecu().setReadOnly(false);
        me.refresh();
    },

    modifierTypeVente: function (newValue, venteId, field) {
        const me = this;
        const viderAssurance = field.confirmationDonnee === newValue;
        const progress = Ext.MessageBox.wait('Veuillez patienter . . .', 'En cours de traitement!');
        Ext.Ajax.request({
            method: 'PUT',
            headers: {'Content-Type': 'application/json'},
            url: '../api/v1/vente/modifiertypevente/' + venteId,
            params: Ext.JSON.encode({typeVenteId: newValue, viderAssurance: viderAssurance}),
            success: function (response, options) {
                progress.hide();
                const result = Ext.JSON.decode(response.responseText, true);
                const dataRetour = result.typeVenteId;
                if (result.success && result.assuranceVidee) {
                    field.setValue(dataRetour);
                    me.resetTitle(dataRetour);
                    me.viderDonneesAssurance();
                    me.getVnoproduitCombo().focus(true, 100);
                    return;
                }
                if (result.success) {
                    me.showAssureContainer(dataRetour);
                    // audit 05 PR-01 : lignes en promotion revenues au prix public (pas de promotion en assurance)
                    if (result.promotionsRetirees > 0 && me.getCurrent()) {
                        me.getCurrent().intPRICE = result.intPRICE;
                        me.getTotalField().setValue(result.intPRICE);
                        me.refresh();
                    }
                    me.getClientSearchTextField().focus(true, 50);
                } else if (result.code === 'CONFIRMATION_REQUISE') {
                    /* le serveur voit un client sur la vente (l'ecran n'en montrait pas) : la question passe dans le
                       bouton, comme d'habitude, au lieu d'une fenetre */
                    field.setValue(dataRetour);
                    const segments = field.findPlugin('segments');
                    if (segments) {
                        segments.armer(newValue, 'Au comptant : retirer le client ?');
                    }
                    return;
                } else {
                    Ext.Msg.alert("Message", result.msg);

                }
                field.setValue(dataRetour);
                me.resetTitle(dataRetour);
                // cas 2 du 03/11 : le type de vente est connu de la combo seulement ici ; les colonnes de reference
                // suivent (retirees au comptant / carnet, construites en assurance)
                me.rafraichirColonnesReferenceTp();
                me.rafraichirColonneComptant(dataRetour);
            },
            failure: function (response, options) {
                progress.hide();
                Ext.Msg.alert("Message", 'Un problème s\'est produit avec le server ' + response.status);
            }

        });

    },

    /* gels du 11/12 : une seule mise en page pour tout le geste (voir enUneMiseEnPage) */
    onTypeVenteSelect: function (field) {
        return this.enUneMiseEnPage(this.onTypeVenteSelectCore, arguments);
    },
    onTypeVenteSelectCore: function (field) {
        const me = this;
        const value = field.getValue();
        if (me.getCurrent()) {
            me.modifierTypeVente(value, me.getCurrent().lgPREENREGISTREMENTID, field);
        } else {
            me.client = null;
            me.ayantDroit = null;
            me.getTpContainerForm().removeAll();
            if (value === "1") {
                me.getMontantRecu().enable();
                me.getMontantRecu().setReadOnly(false);
                me.hideAssureContainer();
                me.getVnoproduitCombo().focus(true, 100);
            } else {
                me.showAssureContainer(value);
                me.getClientSearchTextField().focus(true, 50);
            }
            me.resetTitle(value);
        }
    },
    closeClientLambdaWindow: function () {
        const me = this;
        me.showAndHideInfosStandardClient(false);
        me.getClientLambda().destroy();
        if (!me.getClient()) {
            me.getTypeReglement().setValue('1');
        }
        me.getVnoproduitCombo().focus(true, 100);
    },
    addClientForm: function () {
        const me = this;
        me.getLambdaClientGrid().setVisible(false);
        me.getClientLambdaform().setVisible(true);
        me.getNomLambdaClient().focus(true, 100);
        me.getBtnNewLambda().enable();
    },
    produitCmpAfterRender: function (cmp) {
        const me = this;
        /*
         * Retour du 06/12 : un code colle a la souris (clic droit > Coller) ne lancait aucune recherche : la liste
         * n'est lancee par ExtJS qu'au relachement d'une touche (keyup). L'evenement « input » (collage, couper,
         * frappe) relance la meme recherche differee (doQueryTask) : une touche qui suit la replanifie, sans seconde
         * recherche ; Entree l'annule comme avant (annulerRechercheEnAttente). Une valeur posee par le code ne
         * declenche pas « input ».
         */
        if (cmp.inputEl && !cmp.rechercheAuCollage) {
            cmp.rechercheAuCollage = true;
            cmp.inputEl.on('input', function () {
                /* retour du 13/12 : un article choisi puis efface au clavier revenait a la sortie du champ (forceSelection
                 * remet lastSelection quand le texte ne correspond a aucun article). Champ vide = plus d'article choisi. */
                if (!cmp.isDestroyed && cmp.getRawValue() === ''
                        && (cmp.getValue() || (cmp.lastSelection && cmp.lastSelection.length))) {
                    cmp.clearValue();
                    me.viderInfosProduit();
                }
                if (!cmp.isDestroyed && !cmp.readOnly && !cmp.disabled && cmp.editable !== false && cmp.doQueryTask) {
                    cmp.doQueryTask.delay(cmp.queryDelay);
                }
            });
        }
        /* retour du 14/12 : lettres tapees par-dessus l'article, sans passer par le vide : a la sortie du champ, un texte
         * qui n'est ni le libelle de l'article choisi ni celui d'un article de la liste n'en ramene plus l'ancien (ExtJS
         * remettait lastSelection) ; le champ est vide. Rien ne change pendant la frappe. */
        if (!cmp.sortieSansRetourArticle) {
            cmp.sortieSansRetourArticle = true;
            const assertValueExt = cmp.assertValue;
            cmp.assertValue = function () {
                const texte = cmp.getRawValue();
                const choisi = cmp.lastSelection && cmp.lastSelection.length === 1 ? cmp.lastSelection[0] : null;
                /* libelle exact de l'article choisi remis (meme apres une recherche sans resultat) : il reste choisi */
                const libelleChoisi = choisi && choisi.get ? choisi.get(cmp.displayField) : null;
                const retire = cmp.forceSelection && texte !== cmp.getDisplayValue() && texte !== libelleChoisi
                        && !cmp.findRecordByDisplay(texte);
                if (retire) {
                    cmp.lastSelection = [];
                }
                const resultat = assertValueExt.apply(cmp, arguments);
                /* quatrieme passe Codex : sortie pendant une recherche encore en route : ExtJS ne touche pas au champ
                 * tant que le magasin charge (setValue differe) ; le texte tape restait, avec les infos de l'ancien
                 * article. Meme resultat que sans recherche en route : champ vide. */
                const enChargement = retire && cmp.store && cmp.store.loading;
                if (enChargement) {
                    cmp.value = null;
                    cmp.lastSelection = [];
                    cmp.setRawValue('');
                }
                if (retire && choisi && (enChargement || !cmp.getValue())) {
                    me.viderInfosProduit();
                }
                return resultat;
            };
            /* retour du 14/12 : au retour dans le champ, le texte present est selectionne, la prochaine frappe le
             * remplace. Pas de selectOnFocus d'ExtJS : sa selection est differee (minuterie), et une lettre tapee
             * aussitot apres le clic etait selectionnee puis remplacee par la suivante.
             * - focus au clavier (Tab) ou par le programme : selection immediate ;
             * - focus par un clic : le navigateur pose le curseur au clic ; la selection est faite au relachement si
             *   rien n'a ete selectionne a la souris (glisser, double clic respectes), ou a la premiere touche si
             *   elle arrive avant le relachement (douchette) : aucun caractere perdu. */
            const champ = cmp.inputEl.dom;
            let clicDeFocus = false;
            let curseurAuClic = -1; // position du curseur avant la selection faite au relachement du premier clic
            let selectionAuClic = null; // selection du champ a l'appui du clic (avant que le navigateur la change)
            cmp.inputEl.on('mousedown', function (e) {
                const detail = e.browserEvent ? e.browserEvent.detail : 1;
                /* quatrieme passe Codex : second clic d'un double clic juste apres la selection automatique : le curseur
                 * est remis ou le premier clic l'avait pose, le navigateur selectionne alors le mot comme d'habitude */
                if (detail >= 2 && curseurAuClic >= 0 && document.activeElement === champ) {
                    champ.setSelectionRange(curseurAuClic, curseurAuClic);
                }
                curseurAuClic = -1;
                clicDeFocus = document.activeElement !== champ;
                selectionAuClic = clicDeFocus ? [champ.selectionStart, champ.selectionEnd] : null;
            });
            cmp.inputEl.on('focus', function () {
                if (champ.value && !clicDeFocus) {
                    champ.select();
                }
            });
            cmp.inputEl.on('keydown', function (e) {
                const touche = e.browserEvent ? e.browserEvent.key : '';
                /* quatrieme passe Codex : Maj (ou une autre touche de modification) seule ne decide rien : la touche
                 * qui suit, majuscule comprise, remplace le texte ; Maj + fleche etend la selection depuis le curseur */
                if (!clicDeFocus || /^(Shift|Control|Alt|AltGraph|Meta|CapsLock|OS)$/.test(touche)) {
                    return;
                }
                clicDeFocus = false;
                /* touche frappee avant le relachement : tout le texte, meme si le clic est tombe sur une ancienne
                 * selection (le navigateur ne la defait qu'au relachement ; seul ce mot etait remplace). Une selection
                 * faite en glissant pendant ce clic (differente de celle de l'appui) est respectee (cinquieme passe). */
                const glisse = champ.selectionStart !== champ.selectionEnd && selectionAuClic
                        && (champ.selectionStart !== selectionAuClic[0] || champ.selectionEnd !== selectionAuClic[1]);
                if (champ.value && !glisse && !(e.shiftKey && /^(Arrow|Home|End|Page)/.test(touche))) {
                    champ.select();
                }
            });
            cmp.inputEl.on('mouseup', function (e) {
                if (clicDeFocus) {
                    clicDeFocus = false;
                    if (champ.value && champ.selectionStart === champ.selectionEnd) {
                        curseurAuClic = champ.selectionStart;
                        e.preventDefault();
                        champ.select();
                    }
                }
            });
            cmp.inputEl.on('blur', function () {
                clicDeFocus = false;
            });
        }
        cmp.focus();
    },

    produitSelect: function (cmp, record) {
        const me = this;
        let  typeVente = me.getSafeComboValue('getTypeVenteCombo', '1');
        if (typeVente !== '1') {
            const client = me.getClient();
            if (!client) {
                cmp.clearValue();
                Ext.MessageBox.show({
                    title: 'Message d\'erreur',
                    width: 550,
                    msg: "Veuillez ajouter un client à la vente",
                    buttons: Ext.MessageBox.OK,
                    icon: Ext.MessageBox.ERROR,
                    fn: function (buttonId) {
                        if (buttonId === "ok") {
                            me.getClientSearchTextField().focus(true, 50);
                        }
                    }
                });
                return false;
            }

        }
        // ✅ recherche sûre du record (store peut être null selon l'état du composant)
        let dsCmp = (cmp.getStore) ? cmp.getStore() : cmp.store;
        const item = dsCmp ? (dsCmp.findRecord("lgFAMILLEID", cmp.getValue(), 0, false, false, true)
                || dsCmp.findRecord("intCIP", cmp.getValue(), 0, false, false, true)) : null;
        if (me.choisirKit(cmp, item)) {
            return;
        }
        if (item) {
            const vnoemplacementId = me.getVnoemplacementField();
            me.updateStockField(item.get('intNUMBERAVAILABLE'));
            vnoemplacementId.setValue(item.get('strLIBELLEE'));
            me.afficherPeremptionProche(item.get('lgFAMILLEID'));
            me.getVnoqtyField().focus(true, 100);
        }

    },
    /* Retours du 12/09 (point 12) : peremption la plus proche du produit choisi, meme source que la fenetre de
       detail de la fiche article. Clignote a moins de six mois, sinon bleu gras ; vide sans lot ni date. */
    afficherPeremptionProche: function (produitId) {
        const me = this;
        const champ = me.getPeremptionProcheField();
        if (!champ) {
            return;
        }
        if (!produitId) {
            /* retours du 10/10 (Q6) : apres l'ajout d'une etiquette GS1, son lot et sa peremption restent affiches */
            const g = me.infoGs1Garde;
            /* cinquieme passe Codex : champ vide (ajout, article retire) : une reponse encore en route ne le remplit plus */
            me.peremptionDemandee = null;
            me.peremptionProduit = null;
            champ.setValue(g && Date.now() < g.jusque ? g.html : '');
            return;
        }
        me.infoGs1Garde = null;
        /* cinquieme passe Codex : chaque demande a son numero (A, B puis A : la reponse de la premiere demande de A est
         * aussi ignoree) */
        me.numeroPeremption = (me.numeroPeremption || 0) + 1;
        const demande = me.numeroPeremption;
        me.peremptionDemandee = demande;
        /* sixieme passe Codex : la peremption de l'article precedent ne reste pas affichee pendant le chargement ;
         * septieme passe : le meme article redemande (choix puis Entree) garde la sienne, sans clignotement */
        if (me.peremptionProduit !== produitId) {
            champ.setValue('');
        }
        me.peremptionProduit = produitId;
        Ext.Ajax.request({
            method: 'GET',
            url: '../api/v1/vente/peremption-proche/' + produitId,
            success: function (reponse) {
                if (me.peremptionDemandee !== demande || !me.getPeremptionProcheField()) {
                    return; // un autre produit a ete choisi entre-temps
                }
                const r = Ext.JSON.decode(reponse.responseText, true) || {};
                if (!r.date) {
                    champ.setValue('');
                    return;
                }
                if (!Ext.get('css-peremption-clignote')) {
                    Ext.util.CSS.createStyleSheet(
                            '@keyframes peremptionClignote { 0%, 49% { opacity: 1; } 50%, 100% { opacity: 0.15; } }'
                            + ' .peremption-clignote { color:#d40000;font-weight:bold;'
                            + 'animation: peremptionClignote 1s step-end infinite; }', 'css-peremption-clignote');
                }
                const date = Ext.Date.parse(r.date, 'd/m/Y');
                const limite = Ext.Date.add(new Date(), Ext.Date.MONTH, 6);
                const proche = date && date < limite;
                let texte = Ext.String.htmlEncode(r.date);
                if (r.lot || r.qte) {
                    texte += ' - lot ' + Ext.String.htmlEncode(String(r.lot || '?')) + ' × ' + Ext.String.htmlEncode(String(r.qte || '?'));
                }
                champ.setValue(proche ? '<span class="peremption-clignote">' + texte + '</span>'
                        : '<span style="color:#0D47A1;font-weight:bold;">' + texte + '</span>');
                /* retours du 14/10 : aussi en notification a droite (moins de six mois : orange) */
                if (window.PrestigeToast) {
                    PrestigeToast.afficher(Ext.util.Format.htmlDecode(texte), {niveau: proche ? 'alerte' : 'info',
                        titre: proche ? 'Péremption proche (moins de 6 mois)' : 'Péremption la plus proche', duree: proche ? 6000 : 4000});
                }
            },
            failure: function () {
                /* quatrieme passe Codex : l'echec tardif de l'ancien article n'efface pas la peremption du nouveau */
                if (me.peremptionDemandee !== demande || !me.getPeremptionProcheField()) {
                    return;
                }
                champ.setValue('');
            }
        });
    },
    /* retour du 14/12 : article retire du champ « Produit » (efface, ou autre texte a la sortie du champ) : son stock,
     * son rayon et sa peremption ne restent plus affiches, comme apres un ajout */
    viderInfosProduit: function () {
        const me = this;
        me.updateStockField(0);
        if (me.getVnoemplacementField()) {
            me.getVnoemplacementField().setValue('');
        }
        me.peremptionDemandee = null; // une reponse encore en route pour l'ancien article est ignoree
        me.afficherPeremptionProche(null);
    },
    updateStockField: function (stock) {
        let me = this;
        if (me.getShowStock()) {
            let vnostockField = me.getVnostockField();
            /* journal appaul du 29/11 (A29-1) : ecran de vente ferme, le champ n'existe plus */
            if (vnostockField) {
                vnostockField.setValue(stock);
            }
        }

    },
    /**
     * Retour du 23/10 : la saisie libre reste permise, mais un vendeur tape qui ne correspond a aucun utilisateur est
     * signale des la sortie du champ (et non plus a la fin de la vente) : la vente sera enregistree au nom de
     * l'utilisateur connecte. Ni fenetre ni prise du focus.
     */
    verifierVendeur: function (cmp) {
        const me = this;
        Ext.defer(function () {
            if (cmp.isDestroyed) {
                return;
            }
            const store = cmp.getStore();
            if (store.isLoading()) {
                store.on('load', function () {
                    me.verifierVendeur(cmp);
                }, me, {single: true});
                return;
            }
            const saisi = Ext.String.trim(cmp.getRawValue() || '');
            if (!saisi || store.findExact('lgUSERID', cmp.getValue()) >= 0 || (cmp.vendeurRepris && cmp.getValue() === cmp.vendeurRepris)) {
                me.signalerVendeur(cmp, null);
                return;
            }
            me.signalerVendeur(cmp, 'Vendeur non reconnu : « ' + saisi + ' ». La vente sera enregistrée au nom de l\'utilisateur connecté.'
                    + ' Choisissez un nom dans la liste pour l\'attribuer à un vendeur.');
            me.toastVente('Vendeur non reconnu : la vente sera enregistrée au nom de l\'utilisateur connecté.');
        }, 50);
    },
    /* signal visuel seulement (bordure, infobulle) : pas markInvalid, que la validation de la liste efface et qui
       rendrait le formulaire de vente invalide */
    signalerVendeur: function (cmp, message) {
        const el = cmp.inputEl;
        if (!el) {
            return;
        }
        if (message) {
            el.addCls('vente-vendeur-inconnu');
            el.setStyle({borderColor: '#C62828', backgroundColor: '#FFEBEE'});
            el.dom.setAttribute('data-qtip', Ext.String.htmlEncode(message));
        } else if (el.hasCls('vente-vendeur-inconnu')) {
            el.removeCls('vente-vendeur-inconnu');
            el.setStyle({borderColor: '', backgroundColor: ''});
            el.dom.removeAttribute('data-qtip');
        }
    },
    onUserSelect: function (cmp) {
        const me = this;
        me.signalerVendeur(cmp, null);
        let clientSearchBox = me.getClientSearchTextField(),
                typeVente = me.getSafeComboValue('getTypeVenteCombo', '1');
        if (typeVente === '1') {
            me.getVnoproduitCombo().focus(true, 100);
        } else {
            clientSearchBox.setValue('');
            clientSearchBox.focus(true, 50);
        }

    },
    onTypeRemiseSelect: function () {
        let me = this, combo = me.getVnotypeRemise(), remiseCombo = me.getVnoremise();
        let record = combo.getStore().findRecord('lgTYPEREMISEID', combo.getValue());
        remiseCombo.getStore().loadData(record.get('remises'));
        remiseCombo.focus(false, 100);
    },

    onComputeNet: function () {
        const me = this;
        /* retour du 02/12 : Entree juste au retour d'un ajout ; la reprise du curseur par l'ajout ne doit plus l'emporter */
        me.netDemandeA = Date.now();
        const typeVente = me.getSafeComboValue('getTypeVenteCombo', '1');
        if (typeVente === '1') {
            me.showNetPaidVno();
        } else {
            me.showNetPaidAssurance();

        }
    },
    onNetBtnClick: function () {
        const me = this;
        me.onComputeNet();
    },
    /**
     * Recherche un produit via douchette (API findone/{code}).
     * - mode classique: renseigne stock/emplacement puis focus quantité
     * - mode autoAdd: si résultat unique => ajoute directement qté=1 (sans passer par la saisie quantité)
     */
    checkDouchette(field, autoAdd, code) {
        /* journal du 16/10 : QR publicitaire (lien internet) refuse sans appel au serveur */
        if (window.PrestigeScan && PrestigeScan.refuserSiLien(field, code)) {
            return;
        }
        let me = this;
        autoAdd = (autoAdd === true);
        Ext.Ajax.request({
            method: 'GET',
            headers: {'Content-Type': 'application/json'},
            url: '../api/v1/vente/findone/' + encodeURIComponent(code || field.getValue()),
            success: function (response, options) {
                /* journal appaul du 29/11 (A29-1) : la vendeuse a quitte la vente avant la reponse ; elle concerne un
                   ecran ferme et n'est pas appliquee (ni champs, ni ajout) */
                if (!field || field.isDestroyed || !me.getVnoemplacementField()) {
                    return;
                }
                const result = Ext.JSON.decode(response.responseText, true);
                /* rapport du 26/10 (J6) : une reponse 200 qui n est pas du JSON donne null ; on reste sur le champ */
                if (result && result.success) {
                    let produit = result.data;
                    let vnoemplacementId = me.getVnoemplacementField();
                    me.updateStockField(produit.intNUMBERAVAILABLE);
                    vnoemplacementId.setValue(produit.strLIBELLEE);
                    me.afficherPeremptionProche(produit.lgFAMILLEID);

                    // ✅ Ajout direct si scan => résultat unique
                    if (autoAdd) {
                        try {
                            // On crée un record compatible buildSaleParams (record.get(...))
                            const record = Ext.create('testextjs.model.caisse.Produit', produit);
                            me.addProduitFromScan(record, 1);
                        } catch (e) {
                            // fallback: comportement historique
                            me.getVnoqtyField().focus(true, 100);
                        }
                    } else {
                        me.getVnoqtyField().focus(true, 100);
                    }
                } else if (result && result.ambigu) {
                    /* 17/12/2026 : plusieurs articles portent exactement ce code : aucun ajout silencieux, la liste s'ouvre pour choisir */
                    me.ouvrirChoixCodeAmbigu(field, code || field.getRawValue());
                } else if (autoAdd) {
                    /* vente par kit (05/12) : aucun produit ne porte ce code, c'est peut-etre un kit */
                    me.essayerKit(field, code || field.getValue());
                } else {
                    field.focus(true, 100);
                }

            }

        });

    },

    /*
     * Vente par kit (05/12) : code tape ou scanne, inconnu comme produit. Le serveur dit s'il s'agit d'un kit vendable
     * (parametre a 1, kit actif, vente comptant ou carnet). Kit : ajoute par le meme chemin qu'un produit (creation de
     * la vente au premier article, file d'attente, lignes renvoyees en « mieux »). Sinon : comportement d'avant
     * (curseur dans le champ), et le motif s'il s'agit d'un kit refuse.
     */
    /* retour du 06/12/2026 : kit choisi dans la liste de la recherche (clic, ou fleche + Entree) : il est ajoute par le
     * meme chemin que le code tape (controle du serveur, puis ajout) ; le champ est vide. Rend false pour un produit. */
    /* 17/12/2026 : plusieurs articles portent exactement ce code : aucun ajout silencieux, la liste s'ouvre pour choisir */
    ouvrirChoixCodeAmbigu: function (field, code) {
        if (!field || field.isDestroyed) {
            return;
        }
        if (this.toastVente) {
            this.toastVente('Plusieurs articles portent le code ' + code + ' : choisissez dans la liste');
        }
        field.setRawValue(code);
        field.focus(false, 50);
        if (field.doQuery) {
            field.doQuery(code, false, true);
        }
    },

    choisirKit: function (combo, rec) {
        const me = this;
        const code = rec && rec.get ? rec.get('kitCode') : null;
        if (!code) {
            return false;
        }
        combo.collapse();
        combo.clearValue();
        combo.setRawValue('');
        me.annulerRechercheEnAttente(combo);
        me.essayerKit(combo, code);
        return true;
    },
    essayerKit: function (field, code) {
        const me = this;
        const typeVenteCmp = me.getTypeVenteCombo && me.getTypeVenteCombo();
        const typeVente = typeVenteCmp ? typeVenteCmp.getValue() : null;
        code = Ext.String.trim(String(code || ''));
        if (!code || !typeVente) {
            field.focus(true, 100);
            return;
        }
        Ext.Ajax.request({
            method: 'GET',
            url: '../api/v1/vente/kit/chercher',
            params: {code: code, typeVenteId: typeVente},
            success: function (response) {
                if (!field || field.isDestroyed || !me.getVnoemplacementField()) {
                    return;
                }
                const r = Ext.JSON.decode(response.responseText, true) || {};
                if (!r.kit) {
                    field.focus(true, 100);
                    return;
                }
                if (!r.success) {
                    Ext.MessageBox.show({
                        title: 'Kit non ajouté', width: 550, buttons: Ext.MessageBox.OK, icon: Ext.MessageBox.ERROR,
                        msg: Ext.String.htmlEncode(r.msg || 'Ce kit ne peut pas être vendu ici.'),
                        fn: function () {
                            field.focus(true, 100);
                        }
                    });
                    return;
                }
                me.ajouterKit(code, 1);
            },
            failure: function () {
                field.focus(true, 100);
            }
        });
    },
    ajouterKit: function (code, nombre) {
        const me = this;
        const typeVente = me.getTypeVenteCombo().getValue();
        const data = me.buildSaleParams({get: function () {
            return null;
        }}, 1, typeVente) || {};
        delete data.produitId;
        delete data.itemPu;
        delete data.lotScanne;
        data.kitCode = code;
        data.nombre = nombre || 1;
        const url = '../api/v1/vente/kit/ajouter';
        if (typeVente === '1') {
            me.addVenteVno(data, url, me.getVnoqtyField(), me.getVnoproduitCombo());
        } else {
            me.addVenteAssuarnce(data, url, me.getVnoqtyField(), me.getVnoproduitCombo());
        }
    },
    /* Vente par kit : nombre de kits change (+ / - de la pastille) ou kit entier retire (2e clic sur la corbeille) */
    appelKit: function (url) {
        const me = this;
        if (me.kitEnCours) {
            return;
        }
        me.kitEnCours = true;
        me.toRecalculate = true;
        me.netAmountToPay = null;
        const attente = me.attenteEcran([me.getVnogrid()]);
        const envoi = me.envoiVente();
        Ext.Ajax.request({
            method: 'POST',
            headers: {'Content-Type': 'application/json'},
            url: me.urlAjout(url),
            success: function (response) {
                me.kitEnCours = false;
                attente.hide();
                const r = Ext.JSON.decode(response.responseText, true) || {};
                if (r.success && me.reponsePerimee(envoi)) {
                    return; // support du 08/12 : ecran quitte avant la reponse, le kit est enregistre
                }
                if (r.success) {
                    me.current = Ext.apply(me.getCurrent() || {}, r.data);
                    me.getTotalField().setValue(me.getCurrent().intPRICE);
                    if (r.msg) {
                        me.toastVente(r.msg);
                    }
                    me.apresAjout(r);
                    me.autoComputeNetVno();
                } else {
                    Ext.Msg.alert('Kit', Ext.String.htmlEncode(r.msg || 'Opération refusée.'));
                    me.refresh();
                }
            },
            failure: function (response) {
                me.kitEnCours = false;
                attente.hide();
                Ext.Msg.alert('Kit', 'Le serveur n\'a pas répondu (erreur ' + response.status + '). Réessayez.');
            }
        });
    },
    onKitCellClick: function (view, td, cellIndex, record, tr, rowIndex, e) {
        const me = this;
        const cible = e && e.getTarget ? e.getTarget('.vp-kit-action') : null;
        const pastille = cible ? Ext.fly(cible).up('.vp-kit-pastille') : null;
        if (!cible || !pastille) {
            return;
        }
        e.stopEvent();
        const kitId = pastille.getAttribute('data-kit');
        const n = parseInt(pastille.getAttribute('data-nombre'), 10) || 1;
        const action = cible.getAttribute('data-action');
        const url = '../api/v1/vente/kit/' + encodeURIComponent(kitId);
        if (action === 'plus' && n < 999) {
            me.appelKit(url + '/nombre?nombre=' + (n + 1));
        } else if (action === 'moins' && n > 1) {
            me.appelKit(url + '/nombre?nombre=' + (n - 1));
        } else if (action === 'retirer') {
            me.retirerKitConfirme(me.getVnogrid(), kitId);
        }
    },

    /**
     * Ajout direct d'un produit après scan (résultat unique).
     * Reprend les contrôles de stock/déconditionnement de onQtySpecialKey.
     */
    addProduitFromScan: function (record, qte) {
        const me = this;

        // ✅ IMPORTANT : après un ajout (scan), forcer recalcul net
        me.toRecalculate = true;
        me.netAmountToPay = null;

        // Chemin d'enregistrement : type de vente sécurisé SANS défaut deviné.
        const typeVenteCmp = me.getTypeVenteCombo && me.getTypeVenteCombo();
        if (!typeVenteCmp) {
            me.recoverVenteView();
            return;
        }
        const typeVente = typeVenteCmp.getValue();
        const vente = me.getCurrent();
        const isVno = (typeVente === '1');

        // champs UI
        const qtyField = me.getVnoqtyField();
        const produitCmp = me.getVnoproduitCombo();

        // URL d'ajout
        const url = vente ? '../api/v1/vente/add/item' : isVno ? '../api/v1/vente/add/vno' : '../api/v1/vente/add/assurance';

        if (!record) {
            produitCmp.focus(true, 100);
            return;
        }

        const stock = parseInt(record.get('intNUMBERAVAILABLE'));
        const boolDECONDITIONNE = parseInt(record.get('boolDECONDITIONNE'));
        const lgFAMILLEID = record.get('lgFAMILLEPARENTID');
        qte = parseInt(qte);

        if (qte > 999) {
            Ext.MessageBox.show({
                title: 'Message d\'erreur',
                width: 550,
                msg: "Impossible de saisir une quantit&eacute; sup&eacute;rieure &agrave; 1000",
                buttons: Ext.MessageBox.OK,
                icon: Ext.MessageBox.WARNING,
                fn: function (buttonId) {
                    if (buttonId === "ok") {
                        produitCmp.focus(true, 100);
                    }
                }
            });
            return;
        }

        if (qte <= stock) {
            if (isVno) {
                me.addVenteVno(me.buildSaleParams(record, qte, typeVente), url, qtyField, produitCmp);
            } else {
                me.addVenteAssuarnce(me.buildSaleParams(record, qte, typeVente), url, qtyField, produitCmp);
            }
            return;
        }

        // qte > stock
        if (boolDECONDITIONNE === 1) {
            me.showYesNoPriority({
                title: 'Message d\'erreur',
                width: 550,
                msg: "Stock insuffisant. Voulez-vous faire un déconditionnement ?",
                buttons: Ext.MessageBox.YESNO,
                icon: Ext.MessageBox.WARNING,
                fn: function (buttonId) {
                    if (buttonId === "yes") {
                        Ext.Ajax.request({
                            method: 'GET',
                            headers: {'Content-Type': 'application/json'},
                            url: '../api/v1/vente/search/' + lgFAMILLEID,
                            success: function (response, options) {
                                const result = Ext.JSON.decode(response.responseText, true);
                                if (result.success) {
                                    let produit = result.data;
                                    let qtyDetail = produit.intNUMBERDETAIL,
                                            nbreBoite = produit.intNUMBERAVAILABLE;
                                    let stockParent = (nbreBoite * qtyDetail) + stock;

                                    if (qte <= stockParent) {
                                        if (isVno) {
                                            me.addVenteVno(me.buildSaleParams(record, qte, typeVente), url, qtyField, produitCmp);
                                        } else {
                                            me.addVenteAssuarnce(me.buildSaleParams(record, qte, typeVente), url, qtyField, produitCmp);
                                        }
                                    } else {
                                        Ext.MessageBox.show({
                                            title: 'Message d\'erreur',
                                            width: 550,
                                            msg: "Le stock est insuffisant",
                                            buttons: Ext.MessageBox.OK,
                                            icon: Ext.MessageBox.ERROR,
                                            fn: function (buttonId) {
                                                if (buttonId === "ok") {
                                                    produitCmp.focus(true, 100);
                                                }
                                            }
                                        });
                                    }
                                } else {
                                    Ext.MessageBox.show({
                                        title: 'Message d\'erreur',
                                        width: 550,
                                        msg: "Impossible de poursuivre",
                                        buttons: Ext.MessageBox.OK,
                                        icon: Ext.MessageBox.ERROR,
                                        fn: function (buttonId) {
                                            if (buttonId === "ok") {
                                                produitCmp.focus(true, 100);
                                            }
                                        }
                                    });
                                }
                            },
                            failure: function (response, options) {
                                Ext.Msg.alert("Message", 'Un problème avec le serveur');
                            }
                        });
                    } else {
                        // annulation: retour champ produit, remise à zéro infos
                        qtyField.setValue(1);
                        me.resetProduitCombo(produitCmp);
                        produitCmp.focus(true, 100);
                        me.updateStockField(0);
                        me.getVnoemplacementField().setValue('');
                        me.afficherPeremptionProche(null);
                    }
                }
            }, [produitCmp, qtyField]);
        } else {
            me.showYesNoPriority({
                title: 'Ajout de produit',
                msg: 'Stock insuffisant, voulez-vous forcer le stock ?',
                buttons: Ext.MessageBox.YESNO,
                fn: function (button) {
                    if ('yes' === button) {
                        if (isVno) {
                            me.addVenteVno(me.buildSaleParams(record, qte, typeVente), url, qtyField, produitCmp);
                        } else {
                            me.addVenteAssuarnce(me.buildSaleParams(record, qte, typeVente), url, qtyField, produitCmp);
                        }
                    } else if ('no' === button) {
                        produitCmp.focus(true, 100);
                    }
                },
                icon: Ext.MessageBox.QUESTION
            }, [produitCmp, qtyField]);
        }
    },
    // Lit la valeur d'un combo de façon sûre : si le composant est
    // momentanément indisponible (ref ExtJS détruite), retourne la valeur par
    // défaut au lieu de lever une exception. À RÉSERVER aux chemins d'affichage
    // (calcul net, navigation) : ne JAMAIS l'utiliser pour décider du type d'une
    // vente qu'on enregistre (risque d'enregistrer le mauvais type).
    getSafeComboValue: function (getterName, defaultValue) {
        const me = this;
        const getter = me[getterName];
        if (!getter) {
            return defaultValue;
        }
        const cmp = getter.call(me);
        if (!cmp || cmp.destroyed || !cmp.getValue) {
            return defaultValue;
        }
        const value = cmp.getValue();
        return (value === null || value === undefined || value === '') ? defaultValue : value;
    },
    // Récupère le record produit déjà sélectionné SANS dépendre du store du
    // combo (qui peut être null). On le cherche dans la sélection courante,
    // puis dans lastSelection / valueModels (ExtJS 4), puis dans les stores
    // disponibles. Évite l'erreur "ds is null" dans findRecord.
    /* vrai si le champ produit est intact (non detruit, affiche, liste presente) et qu'aucun article n'y est choisi :
       la reconstruction de l'ecran (recoverVenteView) reste reservee a un composant reellement detruit ou perdu */
    produitVideIntact: function (produitCmp) {
        if (!produitCmp || produitCmp.isDestroyed || produitCmp.destroyed || !produitCmp.rendered || !produitCmp.inputEl) {
            return false;
        }
        const store = produitCmp.getStore ? produitCmp.getStore() : produitCmp.store;
        if (!store || store.isDestroyed || store.destroyed) {
            return false;
        }
        /* liste deroulante detruite seule : ExtJS la reutiliserait a l'ouverture suivante, la reconstruction reste due
           (retour de Codex du 12/12) */
        const liste = produitCmp.picker;
        if (liste && (liste.isDestroyed || liste.destroyed)) {
            return false;
        }
        const valeur = produitCmp.getValue ? produitCmp.getValue() : null;
        return valeur === null || valeur === undefined || String(valeur).trim() === '';
    },
    getSelectedProduitRecord: function (produitCmp) {
        if (!produitCmp) {
            return null;
        }
        const value = produitCmp.getValue ? produitCmp.getValue() : null;
        const matchesValue = function (record) {
            if (!record || !record.get) {
                return false;
            }
            return record.get('lgFAMILLEID') === value || record.get('intCIP') === value;
        };
        const selection = produitCmp.getSelection && produitCmp.getSelection();
        if (matchesValue(selection)) {
            return selection;
        }
        if (produitCmp.lastSelection && produitCmp.lastSelection.length && matchesValue(produitCmp.lastSelection[0])) {
            return produitCmp.lastSelection[0];
        }
        if (produitCmp.valueModels && produitCmp.valueModels.length && matchesValue(produitCmp.valueModels[0])) {
            return produitCmp.valueModels[0];
        }

        let stores = [];
        if (produitCmp.getStore && produitCmp.getStore()) {
            stores.push(produitCmp.getStore());
        }
        if (produitCmp.store && stores.indexOf(produitCmp.store) === -1) {
            stores.push(produitCmp.store);
        }
        if (produitCmp.getPicker && produitCmp.getPicker()) {
            const picker = produitCmp.getPicker();
            const pickerStore = picker && picker.getStore ? picker.getStore() : null;
            if (pickerStore && stores.indexOf(pickerStore) === -1) {
                stores.push(pickerStore);
            }
        }

        for (let i = 0; i < stores.length; i++) {
            const store = stores[i];
            if (!store || !store.findRecord) {
                continue;
            }
            const record = store.findRecord('lgFAMILLEID', value, 0, false, false, true)
                    || store.findRecord('intCIP', value, 0, false, false, true);
            if (record) {
                return record;
            }
        }
        return null;
    },
    // Reconstruit la zone de vente (#contenu) en place lorsqu'un combo ou son
    // store a été détruit/perdu. Évite à l'utilisateur de devoir recharger la
    // page ou vider le cache pour que la validation par ENTRÉE refonctionne.
    recoverVenteView: function () {
        const me = this;
        const contenu = me.getContenu && me.getContenu();
        if (!contenu || contenu.destroyed) {
            return false;
        }
        try {
            const vente = me.getCurrent && me.getCurrent();
            contenu.removeAll();
            const vno = Ext.create('testextjs.view.vente.VenteVNO');
            contenu.add(vno);
            if (vente && vente.lgPREENREGISTREMENTID) {
                // Vente en cours : on recharge ses données (le panier est
                // persisté côté serveur, rien n'est perdu).
                me.loadVenteData(vente.lgPREENREGISTREMENTID);
            } else {
                me.updateComboxFields(null, null, null, null, null);
            }
            const produit = me.getVnoproduitCombo && me.getVnoproduitCombo();
            if (produit) {
                produit.focus(true, 200);
            }
            return true;
        } catch (e) {
            return false;
        }
    },
    /*
     * Retour du 05/12 : Entree alors que le curseur n'est dans aucun champ et qu'aucune fenetre n'est ouverte (detecte
     * par PrestigeScanVente, correctifs-affichage.js) : le curseur revient dans « Produit ». Si une douchette a tape un
     * code dans le vide juste avant, il y est pose et suit le chemin d'Entree dans « Produit » (meme traitement qu'un
     * scan au bon endroit : article ajoute, code inconnu signale, etiquette GS1...).
     */
    onCurseurPerdu: function (vue, code) {
        const me = this;
        const combo = me.getVnoproduitCombo ? me.getVnoproduitCombo() : null;
        if (!combo || combo.destroyed || !combo.isVisible(true)) {
            return;
        }
        if (!code) {
            combo.focus(false, 10);
            return;
        }
        combo.focus(false);
        combo.setRawValue(code);
        const entree = {
            ENTER: Ext.EventObject.ENTER,
            getKey: function () {
                return Ext.EventObject.ENTER;
            },
            stopEvent: Ext.emptyFn,
            preventDefault: Ext.emptyFn,
            stopPropagation: Ext.emptyFn
        };
        me.onProduitSpecialKey(combo, entree);
    },
    onProduitSpecialKey: function (combo, e) {
        const me = this;

        // ✅ Sécuriser l'accès au combo Type de vente (évite l'exception
        // "me.getTypeVenteCombo() is undefined" qui bloquait la saisie produit)
        const typeVenteCmp = me.getTypeVenteCombo && me.getTypeVenteCombo();
        if (!typeVenteCmp) {
            me.recoverVenteView();
            return false;
        }
        // contrôle client inchangé
        const typeVente = typeVenteCmp.getValue();
        if (typeVente !== '1') {
            let client = me.getClient();
            if (!client) {
                Ext.MessageBox.show({
                    title: 'Message d\'erreur',
                    width: 550,
                    msg: "Veuillez ajouter un client à la vente",
                    buttons: Ext.MessageBox.OK,
                    icon: Ext.MessageBox.ERROR,
                    fn: function (buttonId) {
                        if (buttonId === "ok") {
                            me.getClientSearchTextField().focus(true, 50);
                        }
                    }
                });
                return false;
            }
        }

        if (e.getKey() !== e.ENTER) {
            return;
        }
        /* Entree sur l'article dont l'ajout est en cours (curseur rendu au produit des l'envoi) : rien a refaire */
        if (me.entreeSurProduitEnvoye(combo)) {
            e.stopEvent();
            return;
        }

        // retours du 11/10 : etiquette etendue (DataMatrix+, QR+) : refusee a la vente, quel que soit le parametre GS1
        if (me.estEtiquetteEtendue(combo.getRawValue())) {
            e.stopEvent();
            me.refuserEtiquetteEtendue(combo);
            return;
        }
        // 0) retours du 10/10 (Q6) : etiquette GS1 scannee, si la lecture est activee (sinon rien ne change)
        if (me.lectureGs1 && me.ressembleGs1(combo.getRawValue())) {
            e.stopEvent();
            combo.collapse();
            me.lireGs1(combo);
            return;
        }
        // Retours du 10/10 : lecture GS1 desactivee (0) et etiquette 2D scannee : on en tire seulement le CIP (sinon
        // l'EAN), sans appel de plus, et le scan continue comme un code-barres classique (pas de controle de lot).
        if (!me.lectureGs1 && me.ressembleGs1(combo.getRawValue())) {
            const code = me.codeDeGs1(combo.getRawValue());
            if (code) {
                e.stopEvent();
                combo.collapse();
                combo.setRawValue(code);
                me.toastVente('Étiquette 2D : CIP ' + code + ' lu (sans contrôle du lot)');
                me.checkDouchette(combo, true, code);
                return;
            }
        }

        // 1) Si la liste est ouverte, on évite toute validation en arrière plan
        const store = (combo.getStore) ? combo.getStore() : combo.store;

        // Retours du 10/10 : liste ouverte mais VIDE (recherche precedente sans resultat, ex. etiquette 2D lue avec
        // KEY_VENTE_LECTURE_GS1 = 0) : Entree n'est plus avalee, le code saisi est cherche comme liste fermee (douchette).
        if (combo.isExpanded && store && store.getCount && store.getCount() === 0) {
            combo.collapse();
        }

        if (combo.isExpanded && store) {
            const count = store.getCount ? store.getCount() : 0;

            // ✅ si 1 seul résultat, on sélectionne automatiquement
            if (count === 1) {
                e.stopEvent();
                const rec = store.getAt(0);
                if (me.choisirKit(combo, rec)) {
                    return;
                }
                combo.select(rec);
                combo.collapse();

                const vnoemplacementId = me.getVnoemplacementField();
                me.updateStockField(rec.get('intNUMBERAVAILABLE'));
                vnoemplacementId.setValue(rec.get('strLIBELLEE'));
                me.afficherPeremptionProche(rec.get('lgFAMILLEID'));
                me.getVnoqtyField().focus(true, 100);
                return;
            }

            // ✅ si plusieurs résultats : on laisse l’utilisateur choisir (ne pas basculer en quantité)
            e.stopEvent();
            return;
        }

        // 2) Si vide => compute net (comportement existant)
        const v = combo.getValue();
        if (v === null || String(v).trim() === "") {
            let selection = [];
            try {
                selection = combo.getPicker().getSelectionModel().getSelection();
            } catch (e2) {
            }
            if (!selection || selection.length <= 0) {
                me.onComputeNet();
            }
            return;
        }

        // 3) Article choisi dans la liste (la valeur est son identifiant) : renseigner puis saisie de la quantite
        const record = store ? store.findRecord("lgFAMILLEID", v, 0, false, false, true) : null;
        if (me.choisirKit(combo, record)) {
            e.stopEvent();
            return;
        }

        if (record) {
            const vnoemplacementId = me.getVnoemplacementField();
            me.updateStockField(record.get('intNUMBERAVAILABLE'));
            vnoemplacementId.setValue(record.get('strLIBELLEE'));
            me.afficherPeremptionProche(record.get('lgFAMILLEID'));
            me.getVnoqtyField().focus(true, 100);
        } else {
            // Code tape ou scanne (liste fermee) : douchette (API), ajout direct d'une boite.
            // Scan perdu du 08/11 (rejeu de l'heure de pointe) : le meme article scanne une seconde fois etait retrouve
            // dans la liste de la recherche precedente ; l'ecran passait dans « QD » sans rien ajouter, puis la
            // recherche lancee par la frappe (une demi-seconde apres la derniere touche) rouvrait la liste et ramenait
            // le curseur dans la recherche. Des que findone + ajout depassaient la demi-seconde, chaque nouveau scan du
            // meme article etait perdu. Un code tape suit donc toujours le chemin de la douchette, et cette recherche
            // en attente est annulee : Entree a deja traite le code.
            me.annulerRechercheEnAttente(combo);
            me.checkDouchette(combo, true);
        }
    },

    /**
     * Remet le curseur dans la recherche produit, texte selectionne, sauf si une saisie y est deja en cours.
     * Scan tronque du 08/11 (rafale a l'heure de pointe) : le rechargement des lignes, revenu pendant la frappe du code
     * suivant, selectionnait tout le texte ; la suite du code remplacait les chiffres deja tapes (« 26179 » pour
     * « 2026179 »), et findone, qui cherche par debut de code, ne trouvait rien ou un autre article.
     */
    /* vrai si la caissiere vient de demander le net (Entree sur le champ vide) : le curseur va a « montant recu » */
    netVientDEtreDemande: function () {
        return !!this.netDemandeA && Date.now() - this.netDemandeA < 5000;
    },
    focusProduitApresAjout: function (combo) {
        const me = this;
        Ext.defer(function () {
            if (!combo || combo.isDestroyed || me.netVientDEtreDemande()) {
                return;
            }
            /* touches perdues en debut de ligne : curseur deja au produit (rendu des l'envoi) ; focus(true) y
               selectionnait les premiers chiffres du code suivant, que la touche d'apres remplacait */
            if (combo.inputEl && document.activeElement === combo.inputEl.dom && combo.getRawValue && combo.getRawValue()) {
                return;
            }
            combo.focus(true);
        }, 100);
    },
    curseurDansRecherche: function (combo) {
        const me = this;
        Ext.defer(function () {
            if (!combo || combo.isDestroyed || !combo.inputEl || me.netVientDEtreDemande()) {
                return;
            }
            if (document.activeElement === combo.inputEl.dom && combo.getRawValue()) {
                return;
            }
            combo.focus(true);
        }, 100);
    },

    /** Annule la recherche de la liste programmee par la frappe (ExtJS : doQueryTask, queryDelay). */
    annulerRechercheEnAttente: function (combo) {
        try {
            if (combo && combo.doQueryTask) {
                combo.doQueryTask.cancel();
            }
        } catch (e) {
        }
    },
    onMontantRecuVnoKey: function (field, e, options) {
        let me = this;
        if (e.getKey() === e.ENTER) {
            me.montantRecuSansAttente(); // fin d'une rafale (douchette) : le dernier montant est calcule avant la cloture
            let montantVerse = parseInt(field.getValue());
            if (montantVerse >= 0) {
                me.doCloture();

            } else {
                Ext.MessageBox.show({
                    title: 'Message',
                    width: 550,
                    msg: 'Veuillez saisir le montant à payer',
                    buttons: Ext.MessageBox.OK,
                    icon: Ext.MessageBox.WARNING,
                    fn: function (buttonId) {
                        if (buttonId === "ok") {
                            field.focus(true, 50);
                        }
                    }
                });
            }

        }

    },
    /* Ticket monnaie : F7 dans MONTANT RECU ouvre le volet « Monnaie manquante ». Les touches de fonction ne passent
     * pas par specialkey (ExtJS 4) : elles sont lues au keydown. */
    onMontantRecuToucheFonction: function (field, e) {
        const me = this;
        if (e.getKey() === e.F7) {
            e.stopEvent();
            me.montantRecuChangeListener(field, field.getValue());
            me.ouvrirTicketMonnaie();
        }
    },
    onSpecialSpecialKey: function (field, e, options) {
        if (e.getKey() === e.ENTER) {
            const me = this;
            me.refresh();
        }
    },

    /**
     * Recherche pendant la frappe dans « LISTE DES ARTICLES CHOISIS », des deux caracteres.
     *
     * Le declencheur est la VALEUR du champ, jamais la touche : les fleches, la tabulation ou
     * Majuscule ne relancent donc rien, et une saisie rapide n'envoie qu'une seule requete grace
     * au delai de grace. En dessous de deux caracteres on ne cherche pas - sauf quand le champ
     * redevient vide, ou l'on remet la liste complete, sans quoi la caissiere ne pourrait plus y
     * revenir. Entree conserve son role et cherche sans attendre, par onSpecialSpecialKey.
     */
    onQueryFrappe: function (field, e) {
        const me = this;
        if (e.getKey() === e.ENTER) {
            return;
        }
        const valeur = (field.getValue() || '').trim();
        /* plan du 11/12, point 4 : un signe tape en tete est retire (rechercheSansSigne), le champ reste vide ; vide
           avant et vide apres, rien n'a change : pas de rechargement (il reprendrait le focus pendant la frappe) */
        const avant = field.prTexteAvant || '';
        field.prTexteAvant = valeur;
        if (valeur === '' && avant === '') {
            return;
        }
        if (valeur === me.derniereRechercheArticle) {
            return;
        }
        if (valeur.length === 1) {
            return;
        }
        me.derniereRechercheArticle = valeur;
        clearTimeout(me.attenteRechercheArticle);
        me.attenteRechercheArticle = setTimeout(function () {
            const ecran = Ext.ComponentQuery.query('doventemanager')[0];
            if (ecran && !ecran.isDestroyed) {
                me.refresh();
            }
        }, 350);
    },
    onQtySpecialKey: function (field, e, options) {
        if (field.getValue() > 0) {
            if (e.getKey() === e.ENTER) {
                let me = this;
                me.toRecalculate = true;
                let produitCmp = me.getVnoproduitCombo();
                if (!produitCmp) {
                    // Combo produit introuvable (zone de vente corrompue) :
                    // on reconstruit la zone en place plutôt que d'imposer
                    // un rechargement de la page.
                    me.recoverVenteView();
                    return;
                }

                // ✅ Récupère le produit déjà sélectionné SANS dépendre du store
                // (évite "ds is null" dans findRecord).
                let record = me.getSelectedProduitRecord(produitCmp);
                if (!record && me.produitVideIntact(produitCmp)) {
                    /* Gels du 11/12 (moaye, 53 fois par jour) : seconde Entree sur la quantite, le premier ajout a deja
                     * vide le champ produit. Rien a ajouter : l'Entree est ignoree et le curseur revient dans
                     * « Produit », sans reconstruire l'ecran (1,1 a 1,5 s de gel). */
                    me.focusProduitApresAjout(produitCmp);
                    return;
                }
                if (!record) {
                    // Aucun record récupérable (store ET sélection perdus) :
                    // dernier recours, on reconstruit la zone de vente en place
                    // pour rétablir le fonctionnement SANS recharger la page.
                    me.recoverVenteView();
                    return;
                }

                // ✅ Type de vente : sécurisé SANS défaut deviné. C'est un chemin
                // d'enregistrement : si le combo est perdu, on reconstruit plutôt
                // que de risquer d'enregistrer la vente avec le mauvais type.
                const typeVenteCmp = me.getTypeVenteCombo && me.getTypeVenteCombo();
                if (!typeVenteCmp) {
                    me.recoverVenteView();
                    return;
                }
                const typeVente = typeVenteCmp.getValue();
                const vente = me.getCurrent();
                const isVno = (typeVente === '1') ? true : false;
                let url = vente ? '../api/v1/vente/add/item' : isVno ? '../api/v1/vente/add/vno' : '../api/v1/vente/add/assurance';
                if (record) {
                    const stock = parseInt(record.get('intNUMBERAVAILABLE'));
                    const boolDECONDITIONNE = parseInt(record.get('boolDECONDITIONNE'));
                    const lgFAMILLEID = record.get('lgFAMILLEPARENTID');
                    const qte = parseInt(field.getValue());
                    if (qte > 999) {
                        Ext.MessageBox.show({
                            title: 'Message d\'erreur',
                            width: 550,
                            msg: "Impossible de saisir une quantit&eacute; sup&eacute;rieure &agrave; 1000",
                            buttons: Ext.MessageBox.OK,
                            icon: Ext.MessageBox.WARNING,
                            fn: function (buttonId) {
                                if (buttonId === "ok") {
                                    field.focus(true, 100);

                                }
                            }
                        });
                        return;
                    }
                    if (qte <= stock) {
                        if (isVno) {
                            me.addVenteVno(me.buildSaleParams(record, qte, typeVente), url, field, produitCmp);
                        } else {
                            me.addVenteAssuarnce(me.buildSaleParams(record, qte, typeVente), url, field, produitCmp);
                        }

                    } else if (qte > stock) {
                        if (boolDECONDITIONNE === 1) {
                            me.showYesNoPriority({
                                title: 'Message d\'erreur',
                                width: 550,
                                msg: "Stock insuffisant. Voulez-vous faire un déconditionnement ?",
                                buttons: Ext.MessageBox.YESNO,
                                icon: Ext.MessageBox.WARNING,
                                fn: function (buttonId) {
                                    if (buttonId === "yes") {
                                        Ext.Ajax.request({
                                            method: 'GET',
                                            headers: {'Content-Type': 'application/json'},
                                            url: '../api/v1/vente/search/' + lgFAMILLEID,
                                            success: function (response, options) {
                                                const result = Ext.JSON.decode(response.responseText, true);
                                                if (result.success) {
                                                    let produit = result.data;
                                                    let qtyDetail = produit.intNUMBERDETAIL,
                                                            nbreBoite = produit.intNUMBERAVAILABLE;
                                                    let stockParent = (nbreBoite * qtyDetail) + stock;
//
                                                    if (qte <= stockParent) {
                                                        if (isVno) {
                                                            me.addVenteVno(me.buildSaleParams(record, qte, typeVente), url, field, produitCmp);
                                                        } else {
                                                            me.addVenteAssuarnce(me.buildSaleParams(record, qte, typeVente), url, field, produitCmp);
                                                        }
                                                    } else {

                                                        Ext.MessageBox.show({
                                                            title: 'Message d\'erreur',
                                                            width: 550,
                                                            msg: "Le stock est insuffisant",
                                                            buttons: Ext.MessageBox.OK,
                                                            icon: Ext.MessageBox.ERROR,
                                                            fn: function (buttonId) {
                                                                if (buttonId === "ok") {
                                                                    me.getVnoqtyField().focus(true, 100);
                                                                }
                                                            }
                                                        });
                                                    }
                                                } else {

                                                    Ext.MessageBox.show({
                                                        title: 'Message d\'erreur',
                                                        width: 550,
                                                        msg: "Impossible de poursuivre",
                                                        buttons: Ext.MessageBox.OK,
                                                        icon: Ext.MessageBox.ERROR,
                                                        fn: function (buttonId) {
                                                            if (buttonId === "ok") {
                                                                me.getVnoqtyField().focus(true, 100);
                                                            }
                                                        }
                                                    });

                                                }

                                            },
                                            failure: function (response, options) {

                                                Ext.Msg.alert("Message", 'Un problème avec le serveur');

                                            }
                                        });

                                    } else {
                                        me.getVnoqtyField().setValue(1);
                                        produitCmp.clearValue();
                                        produitCmp.setValue(null);
                                        produitCmp.focus(true, 100);
                                        me.updateStockField(0);
                                        me.getVnoemplacementField().setValue('');
                        me.afficherPeremptionProche(null);

                                    }
                                }
                            }, [produitCmp, field]);
                        } else {
                            me.showYesNoPriority({
                                title: 'Ajout de produit',
                                msg: 'Stock insuffisant, voulez-vous forcer le stock ?',
                                buttons: Ext.MessageBox.YESNO,
                                fn: function (button) {
                                    if ('yes' == button) {
                                        if (isVno) {
                                            me.addVenteVno(me.buildSaleParams(record, qte, typeVente), url, field, produitCmp);
                                        } else {
                                            me.addVenteAssuarnce(me.buildSaleParams(record, qte, typeVente), url, field, produitCmp);
                                        }

                                    } else if ('no' == button) {
                                        field.focus(true, 100, function () {
                                        });
                                    }
                                },
                                icon: Ext.MessageBox.QUESTION
                            }, [produitCmp, field]);
                        }
                    }

                }
            }
        }
    },

    /*
     * Demande du 02/12 : effet de chargement de l'ecran de vente (parametre VENTE_EFFET_CHARGEMENT, relu a chaque
     * ouverture de l'ecran). « actuel » : boite « En cours de traitement » puis grille rechargee sous le voile, comme
     * avant. « simple » : memes appels, sans boite ni voile. « mieux » (defaut) : la reponse de l'ajout porte les lignes
     * de la page affichee, la grille change sur place ; a la cloture, elle est videe sans rechargement.
     */
    checkParamEffetChargement: function () {
        const me = this;
        Ext.Ajax.request({
            method: 'GET', url: '../api/v1/app-params/value/VENTE_EFFET_CHARGEMENT',
            success: function (response) {
                const r = Ext.JSON.decode(response.responseText, true) || {};
                me.effetChargement = r.success === true ? String(r.data || '').trim().toLowerCase() : null;
                me.effetListeProduit();
            }
        });
    },
    /* hors « actuel » : la liste de recherche d'article ne montre plus « Recherche... » pendant la frappe */
    effetListeProduit: function () {
        const me = this, combo = me.getVnoproduitCombo && me.getVnoproduitCombo();
        const store = combo && combo.getStore && combo.getStore();
        if (!store || me.effetListeBranche === store) {
            return;
        }
        me.effetListeBranche = store;
        store.on('beforeload', function () {
            const liste = combo.picker, masque = liste && liste.loadMask;
            if (masque && Ext.isObject(masque)) {
                masque.disabled = me.modeEffet() !== 'actuel';
            }
            /* retour du 03/12 (video 11:53) : sans voile, la liste rouverte vide au depart de la recherche affichait
             * « Pas de donnees trouvees » avant la reponse ; le texte vide est retire pendant la recherche */
            if (liste && me.modeEffet() !== 'actuel') {
                if (liste.vpTexteVide === undefined) {
                    liste.vpTexteVide = liste.emptyText;
                }
                liste.emptyText = '';
                if (!store.getCount() && liste.rendered && liste.refresh) {
                    liste.refresh();
                }
            }
        }, me, {priority: 1000});
        /* a la reponse : le texte vide revient (aucun resultat reel = « Pas de donnees trouvees ») */
        store.on('load', function () {
            const liste = combo.picker;
            if (liste && liste.vpTexteVide !== undefined) {
                liste.emptyText = liste.vpTexteVide;
                if (!store.getCount() && liste.rendered && liste.refresh) {
                    liste.refresh();
                }
            }
        }, me);
        /* retour du 03/12 (decision : vider la liste) : la recherche ne part qu'apres une pause de frappe ; jusque-la,
         * la liste ouverte montrait les resultats de la recherche precedente, encore selectionnables (une Entree
         * pouvait prendre l'ancien produit). Hors « actuel », la liste est videe des que le texte tape change : une
         * Entree pendant la pause passe par la recherche par code. Seule la frappe vide la liste (evenement input) :
         * les fleches, la page suivante et le choix d'une ligne n'y touchent pas. */
        const brancherFrappe = function () {
            if (!combo.inputEl || combo.vpFrappeBranchee) {
                return;
            }
            combo.vpFrappeBranchee = true;
            combo.inputEl.on('input', function () {
                if (me.modeEffet() === 'actuel' || !store.getCount()) {
                    return;
                }
                if (String(combo.getRawValue() || '') !== String(combo.lastQuery || '')) {
                    const liste = combo.picker;
                    if (liste) {
                        if (liste.vpTexteVide === undefined) {
                            liste.vpTexteVide = liste.emptyText;
                        }
                        liste.emptyText = '';
                    }
                    store.removeAll();
                    /* retour du 03/12 (video 11:53) : liste vide ouverte = « Pas de donnees trouvees » affiche a tort
                     * pendant la recherche ; on la ferme, elle se rouvre sur les nouveaux resultats */
                    if (combo.isExpanded) {
                        combo.collapse();
                    }
                }
            });
        };
        if (combo.rendered) {
            brancherFrappe();
        } else {
            combo.on('afterrender', brancherFrappe, me, {single: true});
        }
        me.ouvrirListeALaReponse(combo);
    },
    /*
     * Retour du 04/12 (point 6, video 0:09) : en tapant « ca c », la liste s'ouvrait vide (seule la barre « Page 1 sur
     * 1 ») avant les resultats. ExtJS 4.2 (ComboBox.doRemoteQuery) ouvre la liste AVANT la recherche, pour y poser le
     * voile « Recherche... » ; hors « actuel », il n'y a plus de voile et la liste vient d'etre videe par la frappe.
     * Hors « actuel », la liste ne s'ouvre donc qu'a la reponse : avec ses resultats, ou « Pas de donnees trouvees ».
     * Elle ne s'ouvre pas si, entre-temps, le texte a change (une recherche plus recente suivra), une autre recherche
     * est partie, ou Entree / Echap / Tab ont ete frappes (scanner, recherche par code, fermeture voulue).
     * « actuel » garde le chemin d'ExtJS. La recherche elle-meme (parametres, pagination, delai) ne change pas.
     */
    ouvrirListeALaReponse: function (combo) {
        const me = this;
        if (!combo || combo.vpOuvertureALaReponse || !combo.doRemoteQuery) {
            return;
        }
        combo.vpOuvertureALaReponse = true;
        combo.vpJetonRecherche = 0;
        const origine = combo.doRemoteQuery;
        combo.doRemoteQuery = function (queryPlan) {
            if (me.modeEffet() === 'actuel') {
                return origine.apply(combo, arguments);
            }
            const jeton = ++combo.vpJetonRecherche, texte = combo.getRawValue();
            const aLaReponse = function () {
                /* curseur toujours dans le champ (hasFocus d'ExtJS 4.2 n'est pas tenu a jour pour ce champ) */
                const valable = jeton === combo.vpJetonRecherche && !combo.isDestroyed && combo.rendered
                        && combo.getRawValue() === texte && !!combo.inputEl && document.activeElement === combo.inputEl.dom;
                if (valable && !combo.isExpanded) {
                    combo.expand();
                }
                if (valable || combo.picker) {
                    combo.afterQuery(queryPlan);
                }
            };
            if (combo.pageSize) {
                combo.loadPage(1, {rawQuery: queryPlan.rawQuery, callback: aLaReponse});
            } else {
                combo.store.load({params: combo.getParams(queryPlan.query), rawQuery: queryPlan.rawQuery, callback: aLaReponse});
            }
        };
        /* Entree, Echap, Tab pendant la recherche : la reponse n'ouvre plus la liste */
        combo.on('specialkey', function (c, e) {
            const k = e.getKey();
            if (k === e.ENTER || k === e.ESC || k === e.TAB) {
                combo.vpJetonRecherche++;
            }
        }, me, {priority: 1000});
        combo.on('blur', function () {
            combo.vpJetonRecherche++;
        }, me);
    },
    modeEffet: function () {
        const m = this.effetChargement;
        return (m === 'actuel' || m === 'simple') ? m : 'mieux';
    },
    /*
     * Attente d'un appel : en « actuel », la boite modale d'aujourd'hui ; sinon un signe discret sur les composants
     * cites (classe vp-attente), qui passent en lecture seule le temps de l'appel. Rend un objet a {@code hide()}.
     */
    /* message d'un ajout refuse : le produit concerne, le motif, et ce qui reste a faire */
    messageAjoutRefuse: function (comboxProduit, motif, status, texteEnvoye) {
        const produit = texteEnvoye ? Ext.String.trim(String(texteEnvoye))
                : (comboxProduit && comboxProduit.getRawValue ? Ext.String.trim(String(comboxProduit.getRawValue() || '')) : '');
        const quoi = produit ? 'Le produit <b>' + Ext.String.htmlEncode(produit) + '</b> n\'a pas été ajouté à la vente.'
                : 'Le produit n\'a pas été ajouté à la vente.';
        if (status !== undefined) {
            const cause = status === 0 ? 'Le serveur ne répond pas (réseau coupé ?).'
                    : 'Le serveur a rencontré une erreur (code ' + status + ').';
            return quoi + '<br><br>' + cause + '<br><br>Vérifiez les lignes de la vente, puis validez à nouveau le produit.';
        }
        return quoi + '<br><br>' + (motif || 'Motif non précisé.');
    },
    /* hors « actuel » : le code envoye est selectionne, un scan pendant l'attente le remplace au lieu de s'y coller */
    selectionnerTexteEnvoye: function (comboxProduit) {
        if (this.modeEffet() === 'actuel' || !comboxProduit || !comboxProduit.inputEl || !comboxProduit.selectText) {
            return;
        }
        if (document.activeElement === comboxProduit.inputEl.dom) {
            comboxProduit.selectText();
        }
    },
    /*
     * Touches perdues en debut de ligne (test de frappe, cas C ; deja le 30/11) : apres l'Entree de la quantite, le
     * curseur restait dans la quantite, en lecture seule pendant l'ajout, et ne revenait au produit qu'a la reponse ;
     * les premiers chiffres du code suivant, tapes entre-temps, etaient perdus (« 24001 » pour « 8424001 »). Hors
     * « actuel » (boite modale), le curseur passe au produit des l'envoi, texte envoye selectionne : le code tape le
     * remplace, et la reponse le garde (saisieEnCours). Une Entree sur ce texte inchange pendant l'ajout est ignoree
     * (entreeSurProduitEnvoye) : la seconde Entree de moaye ne revient pas a la quantite. Le produit vide par la
     * reponse : une Entree arrivee avant un minuteur de 150 ms pose a la reponse est encore la seconde Entree (avant, elle
     * tombait dans la quantite jusqu'au retour du curseur, minuteur de 100 ms pose a la reponse, et etait ignoree ; un
     * minuteur ne part qu'apres la tache de la reponse, si longue soit-elle) ; plus tard, elle demande le net, comme avant.
     * Video du 21/12 : le nom envoye, selectionne, restait surligne en bleu jusqu'a la reponse (bien visible sur un serveur
     * lent). Le champ est desormais vide a l'envoi (texte affiche seulement : le produit choisi reste la valeur du champ) :
     * le code tape s'y ecrit de meme, rien n'est surligne. Ajout refuse ou en panne : le nom revient (restaurerTexteEnvoye).
     */
    curseurAuProduitPendantAjout: function (field, combo, texteEnvoye) {
        const me = this;
        /* seulement depuis l'Entree de la quantite : un ajout de la douchette ou rejoue par la file ne retient rien */
        me._texteAjoutEnvoye = null;
        if (me.modeEffet() === 'actuel' || !combo || combo.isDestroyed || !combo.inputEl || !field || !field.inputEl) {
            return false;
        }
        if (document.activeElement !== field.inputEl.dom) {
            return false;
        }
        me._texteAjoutEnvoye = texteEnvoye;
        combo.focus(false);
        combo.setRawValue('');
        return true;
    },
    /* ajout refuse ou en panne : le nom vide a l'envoi revient dans « Produit » si rien n'y a ete tape entre-temps */
    restaurerTexteEnvoye: function (combo, texteEnvoye) {
        if (!texteEnvoye || !combo || combo.isDestroyed || !combo.getRawValue || !combo.setRawValue) {
            return;
        }
        if (String(combo.getRawValue() || '') === '') {
            combo.setRawValue(texteEnvoye);
        }
    },
    entreeSurProduitEnvoye: function (combo) {
        const me = this;
        if (me._texteAjoutEnvoye === undefined || me._texteAjoutEnvoye === null || !combo || !combo.getRawValue) {
            return false;
        }
        const texte = String(combo.getRawValue() || ''), enCours = !!(me.ajoutEnCours || me.creationVenteEnCours);
        if (enCours && (texte === '' || texte === me._texteAjoutEnvoye)) {
            return true;
        }
        return texte === '' && me._fenetreSecondeEntree > 0;
    },
    ouvrirFenetreSecondeEntree: function () {
        const me = this;
        me._fenetreSecondeEntree = (me._fenetreSecondeEntree || 0) + 1;
        Ext.defer(function () {
            me._fenetreSecondeEntree--;
        }, 150);
    },
    attenteEcran: function (cibles, saisissables) {
        const me = this;
        if (me.modeEffet() === 'actuel') {
            return Ext.MessageBox.wait('Veuillez patienter . . .', 'En cours de traitement!');
        }
        const liste = Ext.Array.filter(Ext.Array.from(cibles), function (c) {
            return c && c.addCls && !c.isDestroyed && !c.destroyed;
        });
        const etats = Ext.Array.map(liste, function (c) {
            const etat = {c: c, lecture: c.readOnly};
            c.addCls('vp-attente');
            /* retour du 03/12 : le champ produit reste saisissable pendant l'attente (scan de la douchette, mis en file
             * par attendreCreationVente) ; en lecture seule, le code scanne etait perdu sans message */
            if (c.setReadOnly && !c.readOnly && Ext.Array.indexOf(Ext.Array.from(saisissables), c) < 0) {
                c.setReadOnly(true);
            }
            /* grille : aucune autre cellule modifiable tant que la modification precedente n'est pas revenue */
            if (c.editingPlugin && c.editingPlugin.on) {
                etat.bloque = function () {
                    return false;
                };
                c.editingPlugin.on('beforeedit', etat.bloque);
            }
            return etat;
        });
        let fini = false;
        return {
            hide: function () {
                if (fini) {
                    return;
                }
                fini = true;
                Ext.each(etats, function (e) {
                    if (e.c.isDestroyed || e.c.destroyed) {
                        return;
                    }
                    e.c.removeCls('vp-attente');
                    if (e.bloque && e.c.editingPlugin) {
                        e.c.editingPlugin.un('beforeedit', e.bloque);
                    }
                    if (e.c.setReadOnly && !e.lecture) {
                        e.c.setReadOnly(false);
                    }
                });
            }
        };
    },
    /* Demande des lignes avec l'ajout (mode « mieux ») : la page affichee, avec le filtre de la grille. */
    urlAjout: function (url) {
        const me = this;
        if (me.modeEffet() !== 'mieux') {
            return url;
        }
        const store = me.getVnogrid().getStore(), taille = store.pageSize || 10;
        const page = Math.max(1, store.currentPage || 1);
        return Ext.urlAppend(url, Ext.Object.toQueryString({
            lignes: true, start: (page - 1) * taille, limit: taille, query: me.getQueryField().getValue() || ''
        }));
    },
    /*
     * Frappe lente du 12/12 (bisection : depuis e30748294 du 02/12, ajout sans boite modale) : la caissiere tape
     * l'article suivant pendant que la reponse de l'ajout remplit la grille, et chaque touche attendait derriere 2 a 4
     * mises en page de tout l'ecran (230 ms par ajout sur un poste ralenti 4 fois). La suite de l'ajout est jouee en une
     * seule mise en page (voir enUneMiseEnPage).
     */
    apresAjout: function () {
        return this.enUneMiseEnPage(this.apresAjoutCore, arguments);
    },
    /* Suite d'un ajout reussi : lignes recues (mieux), sinon rechargement (sans voile hors « actuel »). */
    apresAjoutCore: function (result) {
        const me = this;
        if (me.modeEffet() === 'mieux' && result.lignes && Ext.isArray(result.lignes.data)) {
            const store = me.getVnogrid().getStore();
            store.loadRawData(result.lignes);
            // la barre de pages et les ecouteurs suivent comme apres un chargement
            store.fireEvent('load', store, store.getRange(), true);
            const vente = me.getCurrent();
            me.curseurDansRecherche(me.getVnoproduitCombo());
            me.verifierInteractions(vente ? vente.lgPREENREGISTREMENTID : null);
            return;
        }
        me.refresh();
    },
    /* Support d'appaul du 08/12 : une reponse du serveur (modification ou ajout de ligne) peut arriver apres la sortie de
       l'ecran (clic sur « Accueil » la meme seconde) ; il n'y a plus de grille ni de champ a rafraichir. */
    venteFermee: function () {
        const v = Ext.ComponentQuery.query('doventemanager')[0];
        return !v || v.isDestroyed || v.destroyed;
    },
    /* Retour de Codex (08/12) : l'ecran et la vente au depart d'un envoi. Une reponse arrivee apres la sortie de l'ecran,
       ou apres l'ouverture d'une autre vente, ne touche plus ni a l'ecran ni a la vente courante : sinon elle remettait
       l'ancienne vente (mise en attente) en vente courante, et l'article suivant partait dans cette vente. */
    envoiVente: function () {
        const vente = this.getCurrent();
        return {vue: Ext.ComponentQuery.query('doventemanager')[0] || null, venteId: vente ? vente.lgPREENREGISTREMENTID : null};
    },
    reponsePerimee: function (envoi) {
        const me = this;
        if (me.venteFermee() || !envoi || Ext.ComponentQuery.query('doventemanager')[0] !== envoi.vue) {
            return true;
        }
        const vente = me.getCurrent(), id = vente ? vente.lgPREENREGISTREMENTID : null;
        /* 2e retour de Codex : vente mise en attente (ou cloturee) dans la meme vue, il n'y a plus de vente courante ;
           la reponse de l'ancienne vente ne doit pas la remettre a l'ecran */
        return !!(envoi.venteId && id !== envoi.venteId);
    },
    refresh: function () {
        const me = this;
        if (me.venteFermee()) {
            return;
        }
        let vente = me.getCurrent();
        let venteId = null;
        if (vente) {
            venteId = vente.lgPREENREGISTREMENTID;
        }
        let query = me.getQueryField().getValue();
        let grid = me.getVnogrid();
        // hors « actuel » : pas de voile « En cours de chargement » sur la grille
        const voile = me.modeEffet() !== 'actuel' ? grid.getView().loadMask : null;
        const voileCoupe = voile && Ext.isObject(voile) && !voile.disabled;
        if (voileCoupe) {
            voile.disabled = true;
        }
        grid.getStore()
                .load(
                        {
                            params: {
                                venteId: venteId,
                                query: query,
                                statut: null
                            }
                            ,
                            callback: function (records, operation, successful) {
                                if (voileCoupe) {
                                    voile.disabled = false;
                                }
                                me.curseurDansRecherche(me.getVnoproduitCombo());
                                me.verifierInteractions(venteId);
                                const vueRef = me.vueVenteReferenceTp();
                                if (vueRef) {
                                    vueRef.remontrerMessageReferenceTp();
                                }
                            }
                        }
                );
    },
    /* Retours du 07/10 : alerte d'interactions entre les articles de la vente. Depuis le 08/12, le serveur ne lit que la
     * table locale t_interaction (jamais un site internet) ; il ne repond rien tant que KEY_INTERACTIONS_VENTE vaut 0.
     * Bandeau au-dessus des lignes, jamais bloquant ; un couple tire de Mayite porte la mention « à relire ». */
    verifierInteractions: function (venteId) {
        const me = this, view = me.getDoventemanager && me.getDoventemanager();
        me.verifierContreIndications(venteId);
        const bandeau = view ? view.down('#bandeauInteractions') : null;
        if (!bandeau) {
            return;
        }
        me.interactionsDemandees = venteId;
        if (!venteId || me.interactionsActives === false) {
            me.afficherInteractions(bandeau, []);
            return;
        }
        Ext.Ajax.request({
            method: 'GET', timeout: 70000,
            url: '../api/v1/monographie/interactions/vente/' + encodeURIComponent(venteId),
            success: function (reponse) {
                const r = Ext.JSON.decode(reponse.responseText, true) || {};
                if (me.interactionsDemandees !== venteId || bandeau.isDestroyed) {
                    return; // une autre vente a ete chargee entre-temps
                }
                if (r.success && r.active === false) {
                    me.interactionsActives = false; // coupe : plus d'appel jusqu'a la prochaine ouverture de l'ecran
                }
                me.afficherInteractions(bandeau, r.success ? (r.alertes || []) : []);
            }
        });
    },
    afficherInteractions: function (bandeau, alertes) {
        const me = this, enc = Ext.String.htmlEncode;
        const etaitVisible = bandeau.isVisible();
        if (!alertes.length) {
            bandeau.update('');
            bandeau.hide();
        } else {
            let h = '<div class="inter-tete">Interactions entre les produits de la vente (' + alertes.length + ')</div>';
            Ext.each(alertes, function (a) {
                const conseil = a.conseilDispensateur || a.analyse || '';
                h += '<div class="inter-ligne g' + (a.gravite || 0) + '" data-qtip="' + enc(enc(conseil)) + '">'
                        + '<span class="mono-niveau">' + enc(a.niveau || '') + '</span>'
                        + (a.aRelire ? '<span class="inter-relire">à relire</span>' : '')
                        + '<b>' + enc(Ext.String.trim(a.nomA || '')) + '</b> + <b>' + enc(Ext.String.trim(a.nomB || '')) + '</b>'
                        + (conseil ? '<span class="inter-conseil"> — ' + enc(conseil) + '</span>' : '') + '</div>';
            });
            bandeau.update(h);
            bandeau.show();
        }
        if (etaitVisible !== bandeau.isVisible() && me._gridFillMode) {
            Ext.defer(function () {
                me.fitGridToPanel(me.getVnogrid());
            }, 50);
        }
    },
    /*
     * Contre-indications du dossier du client (demande du 05/12/2026) : terrains et allergies du client croises avec
     * les produits de la vente, selon les regles de l'officine (menu « Contre-indications »). Bandeau au-dessus des
     * lignes, jamais de fenetre. Mode A : avertissement. Mode B (KEY_CONTRE_INDICATION_MODE) : la vente ne se termine
     * pas tant qu'une contre-indication absolue n'est pas levee ; la levee se confirme dans le bouton (« Passer outre »
     * puis « Vendre quand même ? »), avec le droit P_CONTRE_INDICATION_LEVER, et le serveur refait le controle a la
     * cloture. Vente sans client : rien.
     */
    verifierContreIndications: function (venteId, sansClient, clientChoisi) {
        const me = this, view = me.getDoventemanager && me.getDoventemanager();
        const bandeau = view ? view.down('#bandeauContreIndications') : null;
        if (!bandeau) {
            return;
        }
        const client = sansClient ? null : me.getClient();
        const clientId = clientChoisi || (client && client.get ? (client.get('lgCLIENTID') || null) : null);
        const demande = (venteId || '') + '|' + (clientId || '') + '|' + Date.now();
        me.ciDemande = demande;
        if (!venteId) {
            me.ciEtat = null;
            me.afficherContreIndications(bandeau, null);
            return;
        }
        Ext.Ajax.request({
            method: 'GET', timeout: 30000,
            url: '../api/v1/contre-indications/vente/' + encodeURIComponent(venteId),
            params: clientId ? {clientId: clientId} : {},
            success: function (reponse) {
                const r = Ext.JSON.decode(reponse.responseText, true) || {};
                if (me.ciDemande !== demande || bandeau.isDestroyed) {
                    return; // une autre vente ou un autre client entre-temps
                }
                me.ciEtat = r.success ? Ext.apply({venteId: venteId, demande: demande, clientId: clientId}, r) : null;
                me.afficherContreIndications(bandeau, me.ciEtat);
            }
        });
    },
    afficherContreIndications: function (bandeau, etat) {
        const me = this, enc = Ext.String.htmlEncode;
        const etaitVisible = bandeau.isVisible();
        const alertes = (etat && etat.alertes) || [];
        if (!alertes.length) {
            /* deja vide et cache (cas ordinaire, a chaque ajout) : le vider encore relancait une mise en page de l'ecran */
            if (!bandeau.ciVide || etaitVisible) {
                bandeau.update('');
                bandeau.hide();
                bandeau.ciVide = true;
            }
        } else {
            const aLever = alertes.filter(function (a) {
                return a.bloquante && !a.levee;
            }).length;
            let h = '<div class="ci-tete">Dossier du client : '
                    + (aLever ? aLever + ' contre-indication' + (aLever > 1 ? 's' : '') + ' à lever avant de terminer la vente'
                            : 'contre-indications et précautions') + ' (' + alertes.length + ')</div>';
            Ext.each(alertes, function (a) {
                let action = '';
                if (a.bloquante && !a.levee) {
                    action = etat.peutLever
                            ? '<button type="button" class="ci-lever" data-produit="' + enc(a.produitId) + '" data-regle="'
                            + enc(a.regleId) + '">Passer outre</button>'
                            : '<span class="ci-attente">Un pharmacien doit lever l\'alerte</span>';
                } else if (a.levee) {
                    action = '<span class="ci-levee">Levée</span>';
                }
                const detail = (a.message || '') + (a.conduite ? ' Conduite à tenir : ' + a.conduite : '');
                h += '<div class="ci-ligne g' + (a.gravite || 1) + (a.bloquante && !a.levee ? ' bloquante' : '')
                        + (a.levee ? ' levee' : '') + '">'
                        /* le texte se coupe dans sa propre case : il ne passe jamais sur le bouton (test d'ergonomie) */
                        + '<span class="ci-texte" data-qtip="' + enc(enc(detail)) + '">'
                        + '<span class="ci-niveau">' + enc(a.niveau || '') + '</span>'
                        + '<b>' + enc(Ext.String.trim(a.nom || '')) + '</b>'
                        + ' <span class="ci-terrain">' + enc(a.terrain || '') + '</span> '
                        + '<span class="ci-message">' + enc(detail) + '</span></span>'
                        + (action ? '<span class="ci-action">' + action + '</span>' : '') + '</div>';
            });
            bandeau.ciVide = false;
            bandeau.update(h);
            bandeau.show();
            const el = bandeau.getEl();
            if (el && !bandeau.ciClic) {
                bandeau.ciClic = true;
                el.on('click', function (e, t) {
                    me.onClicLeverContreIndication(t);
                }, me, {delegate: 'button.ci-lever'});
            }
        }
        if (etaitVisible !== bandeau.isVisible() && me._gridFillMode) {
            Ext.defer(function () {
                me.fitGridToPanel(me.getVnogrid());
            }, 50);
        }
    },
    /* Premier clic : le bouton demande « Vendre quand même ? » (5 s) ; second clic : levee enregistree et tracee. */
    onClicLeverContreIndication: function (btn) {
        const me = this, etat = me.ciEtat;
        if (!btn || btn.disabled || !etat) {
            return;
        }
        if (!btn.classList.contains('confirmer')) {
            btn.ciArmeLe = Date.now();
            btn.classList.add('confirmer');
            btn.textContent = 'Vendre quand même ?';
            clearTimeout(btn.ciMinuteur);
            btn.ciMinuteur = setTimeout(function () {
                if (btn.isConnected && !btn.disabled) {
                    btn.classList.remove('confirmer');
                    btn.textContent = 'Passer outre';
                }
            }, 5000);
            return;
        }
        if (Date.now() - (btn.ciArmeLe || 0) < 400) {
            return; // un double-clic ne vaut pas confirmation
        }
        clearTimeout(btn.ciMinuteur);
        btn.disabled = true;
        btn.textContent = 'Levée en cours…';
        const venteId = etat.venteId;
        Ext.Ajax.request({
            method: 'POST', headers: {'Content-Type': 'application/json'},
            url: '../api/v1/contre-indications/vente/' + encodeURIComponent(venteId) + '/levee',
            params: Ext.JSON.encode({clientId: etat.clientId, produitId: btn.getAttribute('data-produit'),
                regleId: btn.getAttribute('data-regle')}),
            success: function (reponse) {
                const r = Ext.JSON.decode(reponse.responseText, true) || {};
                if (!r.success) {
                    me.toastVente(r.msg || 'La contre-indication n\'a pas été levée.');
                }
                me.verifierContreIndications(venteId);
            },
            failure: function (reponse) {
                const r = Ext.JSON.decode(reponse.responseText, true) || {};
                me.toastVente(r.msg || ('La contre-indication n\'a pas été levée (erreur ' + reponse.status + ').'));
                me.verifierContreIndications(venteId);
            }
        });
    },
    /* Mode B : la cloture attend la levee des contre-indications absolues (le serveur refait le controle). */
    bloqueParContreIndication: function () {
        const me = this, e = me.ciEtat, vente = me.getCurrent();
        if (!e || e.mode !== 'B' || !vente || e.venteId !== vente.lgPREENREGISTREMENTID || me.ciDemande !== e.demande) {
            return false;
        }
        const reste = (e.alertes || []).filter(function (a) {
            return a.bloquante && !a.levee;
        });
        if (!reste.length) {
            return false;
        }
        me.signalerContreIndications(reste.length);
        return true;
    },
    signalerContreIndications: function (n) {
        const me = this, view = me.getDoventemanager && me.getDoventemanager();
        const bandeau = view ? view.down('#bandeauContreIndications') : null;
        me.toastVente('Vente non terminée : ' + n + ' contre-indication' + (n > 1 ? 's' : '')
                + ' à lever dans le bandeau du dossier client.');
        if (bandeau && bandeau.getEl()) {
            const el = bandeau.getEl();
            el.removeCls('ci-flash');
            Ext.defer(function () {
                el.addCls('ci-flash');
            }, 20);
            Ext.defer(function () {
                if (!bandeau.isDestroyed) {
                    el.removeCls('ci-flash');
                }
            }, 1600);
        }
    },
    /* Refus du serveur a la cloture (mode B) : bandeau relu et signale, aucune fenetre. */
    refusContreIndication: function (result) {
        const me = this, vente = me.getCurrent();
        me.verifierContreIndications(vente ? vente.lgPREENREGISTREMENTID : null);
        me.signalerContreIndications(result && result.bloquantes ? result.bloquantes : 1);
    },
    /*
     * 19/11 (Moaye, ventes creees en double) : tant que la vente n'existe pas, l'ajout d'un article la cree (add/vno,
     * add/assurance) et l'ecran ne la connait qu'a la reponse. Une seule creation a la fois : un ajout declenche pendant
     * l'attente (double Entree, scan de la douchette) attend la reponse puis part sur la vente creee ; le meme geste
     * repete pendant l'attente est ignore. La creation porte une cle X-Client-Ref : recue deux fois, le serveur rend la
     * meme vente au lieu d'en creer une seconde.
     */
    estCreationVente: function (url, data) {
        return /\/vente\/add\/(vno|assurance)$/.test(url || '')
                || (/\/vente\/kit\/ajouter$/.test(url || '') && !(data && data.venteId));
    },
    attendreCreationVente: function (methode, data, url, field, comboxProduit) {
        const me = this;
        if (me.ajoutEnCours && Date.now() - me.ajoutEnCours.debut > 60000) {
            me.ajoutEnCours = null; // reponse jamais traitee : on ne bloque pas la saisie pour toujours
        }
        const enCours = me.creationVenteEnCours || me.ajoutEnCours;
        if (!enCours) {
            return false;
        }
        me.ajoutsEnAttente = me.ajoutsEnAttente || [];
        /* un article deja accepte puis rejoue (apres l'echec de la creation) n'est jamais ecarte */
        const memeGeste = !me.rejeuCreation && !me.ajoutsEnAttente.length && enCours.data && data
                && enCours.data.produitId === data.produitId && String(enCours.data.qte) === String(data.qte)
                && enCours.data.kitCode === data.kitCode;
        if (!memeGeste) {
            me.ajoutsEnAttente.push({methode: methode, data: data, field: field, comboxProduit: comboxProduit});
        }
        return true;
    },
    cleCreationVente: function (url) {
        const me = this;
        if (!me.cleCreation || me.cleCreation.url !== url) {
            me.cleCreation = {url: url, cle: 'web-' + Date.now().toString(36) + '-' + Math.random().toString(36).slice(2, 12)};
        }
        return me.cleCreation.cle;
    },
    /* fin de la creation : la cle est gardee apres une coupure (le meme envoi rendra la vente si elle a ete creee) */
    finCreationVente: function (garderCle) {
        const me = this;
        me.creationVenteEnCours = null;
        if (!garderCle) {
            me.cleCreation = null;
        }
        me.rejouerAjouts();
    },
    /* un ajout sur une vente existante est seul en vol ; les gestes suivants attendent sa reponse (le meme geste
     * repete est ecarte). Etendu a « actuel » le 03/12 : une double Entree y ajoutait deux unites */
    debutAjout: function (creation, data) {
        const me = this;
        if (!creation) {
            me.ajoutEnCours = {data: data, debut: Date.now()};
            return true;
        }
        return false;
    },
    finAjout: function () {
        const me = this;
        me.ajoutEnCours = null;
        me.rejouerAjouts();
    },
    rejouerAjouts: function () {
        const me = this;
        const file = me.ajoutsEnAttente || [];
        me.ajoutsEnAttente = [];
        me.rejeuCreation = true;
        try {
            Ext.each(file, function (a) {
            const vente = me.getCurrent(), data = Ext.apply({}, a.data);
            let url;
            if (data.kitCode) {
                data.venteId = vente ? vente.lgPREENREGISTREMENTID : null;
                url = '../api/v1/vente/kit/ajouter';
            } else if (vente) {
                data.venteId = vente.lgPREENREGISTREMENTID;
                url = '../api/v1/vente/add/item';
            } else {
                data.venteId = null;
                url = a.methode === 'addVenteVno' ? '../api/v1/vente/add/vno' : '../api/v1/vente/add/assurance';
            }
            me[a.methode](data, url, a.field, a.comboxProduit);
            });
        } finally {
            me.rejeuCreation = false;
        }
    },
    addVenteVno: function (data, url, field, comboxProduit) {
        const me = this;
        me.netDemandeA = null;
        if (me.attendreCreationVente('addVenteVno', data, url, field, comboxProduit)) {
            return;
        }
        const creation = me.estCreationVente(url, data), entetes = {'Content-Type': 'application/json'};
        if (creation) {
            me.creationVenteEnCours = {data: data};
            entetes['X-Client-Ref'] = me.cleCreationVente(url);
        }
        const ajoutSeul = me.debutAjout(creation, data);
        const progress = me.attenteEcran([field, comboxProduit], [comboxProduit]);
        const texteEnvoye = comboxProduit && comboxProduit.getRawValue ? String(comboxProduit.getRawValue() || '') : '';
        me.selectionnerTexteEnvoye(comboxProduit);
        const produitVide = me.curseurAuProduitPendantAjout(field, comboxProduit, texteEnvoye);
        const envoi = me.envoiVente();
        Ext.Ajax.request({
            method: 'POST',
            headers: entetes,
            url: me.urlAjout(url),
            params: Ext.JSON.encode(data),
            /* frappe lente du 12/12 : la reponse de l'ajout (champs remis a zero, total, grille, net) en une seule mise
               en page ; options est cette configuration, qui porte succesAjout */
            success: function (response, options) {
                return me.enUneMiseEnPage(options.succesAjout, [response, options]);
            },
            succesAjout: function (response, options) {
                progress.hide();
                me.ouvrirFenetreSecondeEntree();
                const result = Ext.JSON.decode(response.responseText, true);
                if (result && result.success && me.reponsePerimee(envoi)) {
                    /* support du 08/12 : ecran quitte avant la reponse ; l'ajout est enregistre, plus rien a afficher */
                    if (creation) {
                        me.apresMiseEnPage(me.finCreationVente, [false]);
                    }
                    if (ajoutSeul) {
                        me.apresMiseEnPage(me.finAjout);
                    }
                    return;
                }
                if (result.success) {
                    me.updateStockField(0);
                    me.getVnoemplacementField().setValue('');
                        me.afficherPeremptionProche(null);
                    me.current = result.data;

                    // ✅ IMPORTANT : après ajout article, forcer recalcul net
                    me.toRecalculate = true;
                    me.netAmountToPay = null;

                    me.getTotalField().setValue(me.getCurrent().intPRICE);
                    field.setValue(1);
                    /* hors « actuel » : un code tape pendant l'attente (pas encore valide) reste dans le champ */
                    const saisieEnCours = me.modeEffet() !== 'actuel' && comboxProduit && comboxProduit.getRawValue
                            && String(comboxProduit.getRawValue() || '') !== '' && String(comboxProduit.getRawValue()) !== texteEnvoye;
                    if (!saisieEnCours) {
                        me.resetProduitCombo(comboxProduit);
                        me.focusProduitApresAjout(comboxProduit);
                    }
                    if (data.kitCode && result.msg) {
                        me.toastVente(result.msg);
                    }
                    me.apresAjout(result);
                    // comptant : net à payer recalculé automatiquement à chaque ajout
                    me.autoComputeNetVno();
                } else {
                    if (produitVide) {
                        me.restaurerTexteEnvoye(comboxProduit, texteEnvoye);
                    }
                    Ext.MessageBox.show({
                        title: 'Produit non ajouté',
                        width: 550,
                        msg: me.messageAjoutRefuse(comboxProduit, result.msg, undefined, texteEnvoye),
                        buttons: Ext.MessageBox.OK,
                        icon: Ext.MessageBox.ERROR,
                        fn: function (buttonId) {
                            if (buttonId === "ok") {
                                field.focus(true, 100, function () {
                                });
                            }
                        }
                    });

                }
                if (creation) {
                    me.apresMiseEnPage(me.finCreationVente, [false]);
                }
                if (ajoutSeul) {
                    me.apresMiseEnPage(me.finAjout);
                }

            },
            failure: function (response, options) {
                progress.hide();
                if (produitVide) {
                    me.restaurerTexteEnvoye(comboxProduit, texteEnvoye);
                }
                Ext.Msg.alert('Produit non ajouté', me.messageAjoutRefuse(comboxProduit, null, response.status, texteEnvoye));
                if (creation) {
                    me.finCreationVente(true);
                }
                if (ajoutSeul) {
                    me.finAjout();
                }
            }
        });
    },
    doBeforechangeVno: function (page, currentPage) {
        const me = this;
        let myProxy = me.getVnogrid().getStore().getProxy();
        let vente = me.getCurrent();
        let venteId = null;
        if (vente) {
            venteId = vente.lgPREENREGISTREMENTID;
        }
        var query = me.getQueryField().getValue();
        myProxy.params = {
            venteId: null,
            query: null,
            statut: null

        };
        myProxy.setExtraParam('venteId', venteId);
        myProxy.setExtraParam('query', query);
        myProxy.setExtraParam('statut', null);
    },

    doSearch: function () {
        let me = this;
        me.refresh();
    },
    handleMontantField: function (montantNet) {
        let me = this, typeRegle = me.getVnotypeReglement().getValue();
        if (montantNet > 0 && (typeRegle === '1' || typeRegle === '4')) {
            me.getMontantRecu().setReadOnly(false);
        }
        if (typeRegle !== '1' && typeRegle !== '4') {
            me.getMontantRecu().setValue(montantNet);
        }
    },
    /*
     * Sonde de mai comparee a la version actuelle (22/12) : a chaque article ajoute, le net puis la remise relancaient
     * chacun une mise en page de tout l'ecran. Les valeurs sont posees dans le meme ordre, et l'ecran est mis en page
     * une fois, avant la suite (complement, montant recu) qui trouve donc l'ecran dans le meme etat qu'avant.
     */
    poserEnUneMiseEnPage: function (valeurs) {
        Ext.suspendLayouts();
        try {
            Ext.each(valeurs, function (v) {
                v[0].setValue(v[1]);
            });
        } finally {
            Ext.resumeLayouts(true);
        }
    },
    /*
     * Calcul silencieux du net à payer (vente comptant uniquement) : même
     * appel que le bouton AFFICHER NET mais sans popup d'attente ni vol de
     * focus, pour ne pas ralentir la vente au scan. Réapplique ensuite le
     * mode de règlement courant (montant forcé / complément du fractionné).
     */
    autoComputeNetVno: function (onDone) {
        const me = this, vente = me.getCurrent();
        const typeVente = me.getSafeComboValue('getTypeVenteCombo', '1');
        if (typeVente !== '1' || !vente) {
            return;
        }
        const data = {"remiseId": me.getVnoremise().getValue(), "venteId": vente.lgPREENREGISTREMENTID,
            "checkUg": me.getCheckUg()};
        Ext.Ajax.request({
            method: 'POST',
            headers: {'Content-Type': 'application/json'},
            url: '../api/v1/vente/net/vno',
            params: Ext.JSON.encode(data),
            success: function (response) {
                const result = Ext.JSON.decode(response.responseText, true);
                if (result && result.success) {
                    me.netAmountToPay = result.data;
                    me.toRecalculate = false;
                    const montantNet = me.getNetAmountToPay().montantNet;
                    me.poserEnUneMiseEnPage([[me.getMontantNet(), montantNet],
                        [me.getVnomontantRemise(), me.getNetAmountToPay().remise]]);
                    if (me.getExtraModeReglementId()) {
                        // fractionné en cours : on recalcule le complément sans
                        // écraser la part principale saisie
                        me.handleExtraAmountInputValue();
                    } else {
                        me.handleMontantField(montantNet);
                    }
                    if (Ext.isFunction(onDone)) {
                        onDone();
                    }
                }
            },
            failure: function () {
                // silencieux : le bouton AFFICHER NET A PAYER reste disponible
            }
        });
    },
    /*
     * Calcul silencieux du net à payer (vente assurance/carnet) : même appel
     * que AFFICHER NET mais sans popup, sans message ni vol de focus. Les
     * contrôles bloquants (n° de bon, tiers-payant) restent portés par le
     * bouton et la clôture : ici on passe simplement si la vente n'est pas
     * prête (pas de tiers-payant).
     */
    autoComputeNetAssurance: function (onDone) {
        const me = this, vente = me.getCurrent();
        if (me.quandClientRattache(Ext.bind(me.autoComputeNetAssurance, me, [onDone]))) {
            return;
        }
        const typeVente = me.getSafeComboValue('getTypeVenteCombo', '1');
        if ((typeVente !== '2' && typeVente !== '3') || !vente) {
            return;
        }
        const tierspayants = me.buildAssuranceData();
        if (!tierspayants || tierspayants.length === 0) {
            return;
        }
        Ext.Ajax.request({
            method: 'POST',
            headers: {'Content-Type': 'application/json'},
            url: '../api/v1/vente/net/assurance',
            params: Ext.JSON.encode({"remiseId": me.getVnoremise().getValue(),
                "venteId": vente.lgPREENREGISTREMENTID, "tierspayants": tierspayants}),
            success: function (response) {
                const result = Ext.JSON.decode(response.responseText, true);
                if (result && result.success) {
                    me.netAmountToPay = result.data;
                    me.toRecalculate = false;
                    const montantNet = me.getNetAmountToPay().montantNet;
                    me.poserEnUneMiseEnPage([[me.getMontantNet(), montantNet],
                        [me.getVnomontantRemise(), me.getNetAmountToPay().remise],
                        [me.getMontantTp(), me.getNetAmountToPay().montantTp]]);
                    me.afficherDetailTp(me.getNetAmountToPay());
                    me.afficherRailComptant(me.getNetAmountToPay());
                    me.handleMontantField(montantNet);
                    if (Ext.isFunction(onDone)) {
                        onDone();
                    }
                }
            },
            failure: function () {
                // silencieux : le bouton AFFICHER NET A PAYER reste disponible
            }
        });
    },
    /*
     * Recalcul du net après une modification de la vente dans la grille
     * (prix, quantité, suppression) — dispatch selon le type de vente.
     */
    autoComputeNetAfterChange: function () {
        const me = this;
        if (me.venteFermee()) {
            return;
        }
        const typeVente = me.getSafeComboValue('getTypeVenteCombo', '1');
        if (typeVente === '1') {
            me.autoComputeNetVno();
        } else if (typeVente === '2' || typeVente === '3') {
            me.autoComputeNetAssurance();
        }
    },
    showNetPaidVno: function () {
        const me = this;
        let vente = me.getCurrent(), remiseId = me.getVnoremise().getValue();
        if (vente) {
            let venteId = vente.lgPREENREGISTREMENTID;
            let data = {"remiseId": remiseId, "venteId": venteId, "checkUg": me.getCheckUg()};
            let progress = me.attenteEcran([me.getMontantNet()]);
            Ext.Ajax.request({
                method: 'POST',
                headers: {'Content-Type': 'application/json'},
                url: '../api/v1/vente/net/vno',
                params: Ext.JSON.encode(data),
                success: function (response, options) {
                    progress.hide();
                    const result = Ext.JSON.decode(response.responseText, true);
                    if (result.success) {
                        me.netAmountToPay = result.data;
                        me.toRecalculate = false;
                        let montantNet = me.getNetAmountToPay().montantNet;
                        me.getMontantNet().setValue(me.getNetAmountToPay().montantNet);
                        me.getVnomontantRemise().setValue(me.getNetAmountToPay().remise);
                        me.handleMontantField(montantNet);
                        me.getMontantRecu().focus(true, 50);

                    } else {
                        me.getVnoproduitCombo().focus();

                    }

                },
                failure: function (response, options) {
                    progress.hide();
                    Ext.Msg.alert("Message", 'server-side failure with status code' + response.status);
                }

            });
        }
    },
    onbtncloturerVnoComptant: function (typeRegleId) {
        const me = this;
        let vente = me.getCurrent();
        let client = me.getClient();
        let clientId = null;
        let commentaire = '';
        const medecinId = me.getMedecinId();
        if (client) {
            clientId = client.get('lgCLIENTID');
            commentaire = me.getCommentaire().getValue();
        }
        let nom = "", banque = "", lieux = "";
        if (typeRegleId !== '1' && typeRegleId !== '4') {
            if (me.getRefCb()) {
                nom = me.getRefCb().getValue();
                banque = me.getBanque().getValue();
                lieux = me.getLieuxBanque().getValue();
            }
        }

        if (vente) {
            let venteId = vente.lgPREENREGISTREMENTID;

            let data = me.getNetAmountToPay();
            if (!data) {
                /* J24 : net pas encore recu, on le redemande au lieu de cloturer sans lui */
                if (me.getTypeVenteCombo().getValue() === '1') {
                    me.showNetPaidVno();
                } else {
                    me.showNetPaidAssurance();
                }
                return;
            }
            let netTopay = data.montantNet;

            // Chemin de clôture (soumission) : si l'un des combos décisifs est
            // perdu, on NE devine PAS de valeur (risque d'enregistrer une vente
            // erronée). On reconstruit la zone de vente et on abandonne la
            // clôture proprement plutôt que de figer ou de soumettre faux.
            const typeVenteCmpC = me.getTypeVenteCombo && me.getTypeVenteCombo();
            const natureCmpC = me.getNatureCombo && me.getNatureCombo();
            const userCmpC = me.getUserCombo && me.getUserCombo();
            if (!typeVenteCmpC || !natureCmpC || !userCmpC) {
                me.recoverVenteView();
                return false;
            }

            let typeVenteCombo = typeVenteCmpC.getValue(),
                    remiseId = me.getVnoremise().getValue(),
                    natureCombo = natureCmpC.getValue(),
                    userCombo = userCmpC.getValue(),
                    montantRecu = me.getMontantRecu().getValue();
            let montantExtra = 0;
            const montantExtraCmp = me.getMontantExtra();
            if (!montantExtraCmp?.hidden) {
                // Champ du second mode affiché mais VIDE (effacé par la caissière avant de
                // ressaisir, ou vidé par un recalcul) : parseInt('') vaut NaN, le montant reçu
                // devenait NaN, envoyé « null » au serveur, qui plantait APRES le passage de la
                // vente en terminée : vente terminée sans mouvement de caisse, ticket impossible.
                // On refuse ici, avec le curseur sur le champ à compléter.
                if (me.montantExtraVide(montantExtraCmp)) {
                    me.showMontantExtraRequisMessage();
                    return false;
                }
                montantExtra = parseInt(montantExtraCmp.getValue(), 10) || 0;
            }
            montantRecu = (parseInt(montantRecu, 10) || 0) + montantExtra;
            if (typeRegleId === '1' && parseInt(montantRecu) < parseInt(netTopay)) {
                if (me.getExtraModeReglementId()) {
                    // un second mode est déjà choisi : le total saisi ne couvre pas le net
                    Ext.MessageBox.show({
                        title: 'Message d\'erreur',
                        width: 550,
                        msg: 'Le total espèces + mode mobile est inférieur au net à payer de <span style="color: black; font-size: 1rem;font-weight: 900;">' + Ext.util.Format.number(netTopay, '0,000.') + '</span>',
                        buttons: Ext.MessageBox.OK,
                        icon: Ext.MessageBox.ERROR,
                        fn: function (buttonId) {
                            if (buttonId === "ok") {
                                me.getMontantRecu().focus(true, 50);
                            }
                        }
                    });
                    return false;
                }
                me.handleExtraModePayment(netTopay);

                return false;
            } else if (typeRegleId === '1' && me.getExtraModeReglementId()
                    && montantExtra > parseInt(netTopay)) {
                // défensif : jamais de monnaie sur la part mobile
                Ext.MessageBox.show({
                    title: 'Message d\'erreur',
                    width: 550,
                    msg: 'Le montant du mode mobile ne peut pas dépasser le net à payer',
                    buttons: Ext.MessageBox.OK,
                    icon: Ext.MessageBox.ERROR
                });
                return false;
            } else if (typeRegleId === '1' && me.getExtraModeReglementId()
                    && me.getExtraModeReglementId() !== me.MODE_TICKET_MONNAIE /* lot 6 : le ticket peut regler seul */
                    && ((parseInt(me.getMontantRecu().getValue(), 10) || 0) <= 0
                            || (montantExtra > 0 && montantExtra >= parseInt(netTopay)))) {
                // Symétrique du contrôle mobile + mobile (les deux parts > 0) :
                // pas de clôture espèces + mobile avec une part espèces nulle —
                // montant reçu vide/0, ou part mobile couvrant tout le net
                // (la part espèces encaissée serait 0 : vente 100% mobile
                // à passer par le mode mobile principal)
                me.showMontantRecuRequisMessage();
                return false;
            } else if (me.isMobileMode(typeRegleId) && me.getExtraModeReglementId()) {
                // Fractionnement mobile + mobile : la somme des deux parts doit
                // couvrir exactement le net à payer (pas de monnaie sur du mobile)
                const partPrincipale = parseInt(me.getMontantRecu().getValue()) || 0;
                if (montantExtra === 0 && partPrincipale === parseInt(netTopay)) {
                    // Le mode principal couvre finalement tout : retour au mono-règlement
                    me.resetExtraModeCmp();
                } else if (partPrincipale <= 0 || montantExtra <= 0
                        || (partPrincipale + montantExtra) !== parseInt(netTopay)) {
                    Ext.MessageBox.show({
                        title: 'Message d\'erreur',
                        width: 550,
                        msg: 'La somme des deux modes de règlement doit être égale au net à payer de <span style="color: black; font-size: 1rem;font-weight: 900;">' + Ext.util.Format.number(netTopay, '0,000.') + '</span>',
                        buttons: Ext.MessageBox.OK,
                        icon: Ext.MessageBox.ERROR,
                        fn: function (buttonId) {
                            if (buttonId === "ok") {
                                me.getMontantRecu().focus(true, 50);
                            }
                        }
                    });
                    return false;
                }
            } else if (typeRegleId === '6' || typeRegleId === '3' || typeRegleId === '2') {
                montantRecu = netTopay;
            }

            let montantRemis = (montantRecu > netTopay) ? montantRecu - netTopay : 0;
            let totalRecap = data.montant;
            let montantPaye = montantRecu - montantRemis;
            let param = {
                "typeVenteId": typeVenteCombo,
                "natureVenteId": natureCombo,
                "devis": false,
                "remiseId": remiseId,
                "venteId": venteId,
                "userVendeurId": userCombo,
                "userConseilId": me.conseilChoisi(), // retours du 13/10 (point 11), facultatif
                "montantRecu": montantRecu,
                "montantRemis": montantRemis,
                "montantPaye": montantPaye,
                "totalRecap": totalRecap,
                "partTP": 0,
                "typeRegleId": typeRegleId,
                "clientId": clientId,
                "nom": nom,
                "commentaire": commentaire,
                "banque": banque,
                "lieux": lieux,
                "marge": data.marge,
                "medecinId": medecinId,
                "data": data,
                "reglements": me.buildModeReglements(typeRegleId, netTopay)
            };
            if (!me.poserCodesMobile(param)) {
                return false;
            }
            const remisTicket = me.paramTicketMonnaie(param);
            if (remisTicket === false) {
                return false;
            }
            if (remisTicket !== null) {
                montantRemis = remisTicket;
            }
            if (me.getExtraModeReglementId() === me.MODE_TICKET_MONNAIE && me.ticketsMonnaieDispo) {
                /* lot 6 : les tickets du client, debites dans cet ordre par le serveur */
                param.ticketsMonnaie = (me.ticketsMonnaieDispo.tickets || []).map(function (t) {
                    return t.numero;
                });
            }
            if (me.getExtraModeReglementId()) {
                if (Ext.isEmpty(client)) {
                    Ext.MessageBox.show({
                        title: 'Message d\'erreur',
                        width: 550,
                        msg: 'Vous devez ajouter un client à la vente pour continuer',
                        buttons: Ext.MessageBox.OK,
                        icon: Ext.MessageBox.ERROR,
                        fn: function (buttonId) {
                            if (buttonId === "ok") {
                                me.showAndHideInfosStandardClient(true);
                            }
                        }
                    });
                } else {
                    me.closeVenteVno(param, montantRemis, typeVenteCombo);
                }

            } else {
                me.closeVenteVno(param, montantRemis, typeVenteCombo);
            }

        }
    },
    closeVenteVno: function (param, montantRemis, typeVenteCombo) {
        const me = this;
        if (me.venteDejaEncaissee(param.venteId)) {
            return;
        }
        if (me.bloqueParContreIndication()) {
            return;
        }
        if (!me.prendreVerrouCloture()) {
            return;
        }
        /* La suite d'une cloture reussie, nommee une fois : elle sert aussi quand la reponse s'est perdue et
         * qu'on a retrouve la vente encaissee - la caissiere doit alors voir exactement la meme chose. */
        const apresSucces = function () {
            if (!me.getTicketCaisse()) {
                me.onPrintTicket(param, typeVenteCombo);
                me.resetAll(montantRemis);
                if (me.retourApres) {
                    me.retourApresCloture();
                } else {
                    me.getVnoproduitCombo().focus(false, 100, function () {
                    });
                }
                return;
            }
            Ext.MessageBox.show({
                title: 'Impression du ticket',
                msg: 'Voulez-vous imprimer le ticket ?',
                buttons: Ext.MessageBox.YESNO,
                fn: function (button) {
                    if ('yes' == button) {
                        me.onPrintTicket(param, typeVenteCombo);
                    }
                    me.resetAll(montantRemis);
                    if (me.retourApres) {
                        me.retourApresCloture();
                    } else {
                        me.getVnoproduitCombo().focus(false, 100, function () {
                        });
                    }
                },
                icon: Ext.MessageBox.QUESTION
            });
        };
        const progress = me.attenteEcran([me.getVnobtnCloture()]);
        Ext.Ajax.request({
            method: 'POST',
            headers: {'Content-Type': 'application/json'},
            url: '../api/v1/vente/cloturer/vno',
            params: Ext.JSON.encode(me.corpsCloture(param)),
            timeout: me.delaiCloture,
            success: function (response, options) {
                me.rendreVerrouCloture();
                /* le serveur a repondu : l'issue est connue, la trace du poste n'a plus lieu d'etre */
                me.oublierClotureEnSuspens(param.venteId);
                const result = Ext.JSON.decode(response.responseText, true);
                progress.hide();
                if (result.success) {
                    me.noterVenteEncaissee(param.venteId);
                    apresSucces();
                    me.afficherDernierTicketMonnaie(result.ticketMonnaie);
                } else {
                    let codeError = result.codeError;
                    //il faut ajouter un medecin à la vente 
                    if (result.ticketMonnaieRefuse && me.ticketMonnaieOuvert()) {
                        me.refusTicketMonnaie(result);
                    } else if (codeError === 'SANS_CHANGEMENT') {
                        me.retourSansChangement(result.msg);
                    } else if (codeError === 'CODE_MOBILE') {
                        /* parametre active pendant que l'ecran etait ouvert */
                        me.codeMobileActif = true;
                        me.majCodesMobile();
                        me.refusCodeMobile(me.codeMobileCmp('codeMobile').isVisible() ? me.codeMobileCmp('codeMobile') : me.codeMobileCmp('codeMobileExtra'));
                    } else if (codeError === 'CONTRE_INDICATION') {
                        me.refusContreIndication(result);
                    } else if (codeError === 1) {
                        // Vente ordonnanciere : client puis medecin, sur un seul ecran (retour du 08/09).
                        me.ouvrirParcoursOrdonnance();
                    } else if (codeError === 2) {

                        me.getInfosClientStandard().show();
                        me.openClientLambdaSearchWindow();


                    } else {
                        Ext.MessageBox.show({
                            title: 'Message d\'erreur',
                            width: 550,
                            msg: result.msg,
                            buttons: Ext.MessageBox.OK,
                            icon: Ext.MessageBox.ERROR,
                            fn: function (buttonId) {
                                if (buttonId === "ok") {
                                    me.getMontantRecu().focus(true, 100);
                                }
                            }
                        });
                    }
                }

            },
            failure: function (response, options) {
                me.rendreVerrouCloture();
                progress.hide();
                me.apresEchecCloture('/api/v1/vente/cloturer/vno', param.venteId, response, apresSucces,
                        function () {
                            me.closeVenteVno(param, montantRemis, typeVenteCombo);
                        });
            }

        });
    },
    handleMobileMoney: function () {
        const me = this;
        me.getCbContainer().hide();
        me.refreshBtnClientComptant();
        if (Ext.isEmpty(me.getClient())) {
            me.showAndHideInfosStandardClient(true);
        }
        if (me.getNetAmountToPay()) {
            me.getMontantRecu().setValue(me.getNetAmountToPay().montantNet);
        }
        me.getMontantRecu().setReadOnly(true);
        // Paiement fractionné mobile + mobile : vente comptant, et vente assurance depuis le 12/12 (decision de
        // l'utilisateur) ; pas en carnet (en general pris en charge a 100 %)
        const typeVenteCmp = me.getTypeVenteCombo && me.getTypeVenteCombo();
        if (typeVenteCmp && (typeVenteCmp.getValue() === '1' || typeVenteCmp.getValue() === '2')) {
            me.getBtnExtraMode()?.show();
        }
    },

    onTypeReglementExpand: function () {
        this.rafraichirClassementModes();
    },

    isMobileMode: function (typeRegleId) {
        return this.mobileModeIds.indexOf(typeRegleId) !== -1;
    },

    onBtnExtraModeClick: function () {
        const me = this;
        if (!me.getNetAmountToPay()) {
            Ext.MessageBox.show({
                title: 'Message',
                width: 550,
                msg: 'Veuillez ajouter des produits à la vente avant de fractionner le règlement',
                buttons: Ext.MessageBox.OK,
                icon: Ext.MessageBox.WARNING,
                fn: function (buttonId) {
                    if (buttonId === "ok") {
                        me.getVnoproduitCombo().focus(true, 100);
                    }
                }
            });
            return;
        }
        const typeRegle = me.getVnotypeReglement().getValue();
        /* La liste est relue AVANT d'ouvrir : un mode cree ou desactive pendant que la caisse est
         * restee ouverte - elles le restent toute la journee - doit valoir des l'ouverture
         * suivante, sans redemarrer l'application. La fenetre s'ouvre sans attendre la reponse :
         * son propre magasin est charge ensuite, et le filtre est applique a ce chargement. */
        me.chargerModesMobileMoney();
        Ext.create('testextjs.view.vente.ReglementGrid', {
            title: 'AJOUTEZ UN AUTRE MODE MOBILE',
            excludeModeId: typeRegle,
            // Fonction et non tableau fige : le filtre lit la liste AU MOMENT du chargement,
            // donc apres la reponse du serveur demandee juste au-dessus.
            onlyModeIds: function () {
                return me.mobileModeIds;
            }
        }).show();
    },
    showAndHideCbInfos: function (v) {
        const me = this;
        if (v === '2' || v === '3' || v === '6') {
            me.getCbContainer().show();
            if (v !== '6') {
                me.getRefCb().setFieldLabel('NOM');
                me.getMontantRecu().setReadOnly(true);
            } else {
                me.getRefCb().setFieldLabel('REFERENCE');
                me.getMontantRecu().setReadOnly(false);
            }
        } else {

            me.getCbContainer().hide();
        }
    },
    showAndHideInfosStandardClient: function (showOrHide) {
        const me = this;
        if (showOrHide) {
            me.getInfosClientStandard().show();
            if (!me.getClient()) {
                me.openClientLambdaSearchWindow();
            }

        } else {
            if (!me.getClient())
                me.getInfosClientStandard().hide();
        }


    }
    ,
    removeItemVno: function (grid, rowIndex, colIndex) {
        const me = this;
        me.toRecalculate = true;
        let record = grid.getStore().getAt(colIndex);
        /* vente par kit : la ligne porte un kit, elle ne se retire pas seule (le kit se retire par le ✕ de sa pastille) */
        if (record && (record.get('quantiteKits') || 0) > 0) {
            me.toastVente('« ' + record.get('strNAME') + ' » fait partie d’un kit : retirez le kit entier avec le ✕ de sa pastille.');
            return;
        }
        /* Journal d'appaul du 21/11 (N1) : la quantite tapee dans la ligne part a la validation de la cellule, au
         * meme clic que « Supprimer le produit ». La ligne est notee retiree : sa modification n'est plus envoyee
         * (voir updateventeOngrid). Si le retrait echoue, la ligne redevient modifiable. */
        const idLigne = record.get('lgPREENREGISTREMENTDETAILID');
        me.lignesRetirees = me.lignesRetirees || {};
        /* retour du 03/12 (VENTE_EFFET_CHARGEMENT hors « actuel ») : pas de boite ; la grille palpite et un second
         * clic de suppression pendant l'attente est ignore (en « actuel », la boite modale le bloquait deja) */
        if (me.modeEffet() !== 'actuel' && me.retraitEnCours) {
            return;
        }
        me.lignesRetirees[idLigne] = true;
        me.retraitEnCours = me.modeEffet() !== 'actuel';
        const attente = me.attenteEcran([me.getVnogrid()]);
        const progress = {hide: function () {
            me.retraitEnCours = false;
            attente.hide();
        }};
        const envoi = me.envoiVente();
        Ext.Ajax.request({
            method: 'POST',
            headers: {'Content-Type': 'application/json'},
            url: '../api/v1/vente/remove/vno/item/' + idLigne,
            success: function (response, options) {
                progress.hide();
                const result = Ext.JSON.decode(response.responseText, true);
                if (!result || !result.success) {
                    delete me.lignesRetirees[idLigne];
                }
                if (result && result.success && me.reponsePerimee(envoi)) {
                    return; // retour de Codex (08/12) : ecran quitte ou autre vente ouverte, le retrait est enregistre
                }
                if (result.success) {
                    me.netAmountToPay = result.data;
                    me.getTotalField().setValue(me.getNetAmountToPay().montant);
                    me.getMontantNet().setValue(me.getNetAmountToPay().montantNet);
                    me.getVnomontantRemise().setValue(me.getNetAmountToPay().remise);
                    me.getVnoproduitCombo()
                            .focus(false, 100);
                    me.refresh();
                } else {
                    /* Retrait refuse (vente cloturee entre-temps par une autre caisse, ligne disparue) :
                     * le motif est affiche et la vente est relue pour que l'ecran cesse de montrer
                     * une vente qui n'est plus modifiable. */
                    Ext.Msg.alert('Retrait du produit', result.msg || 'Le produit n\'a pas pu être retiré');
                    me.refresh();
                }
            },
            failure: function (response, options) {
                progress.hide();
                delete me.lignesRetirees[idLigne];
                Ext.Msg.alert('Retrait du produit',
                        'Le serveur n\'a pas répondu (erreur ' + response.status + '). Réessayez.');
            }
        });
    }
    ,
    /*
     * Vente par kit : retrait du kit entier. Pas de fenetre : le 1er clic sur le ✕ de la pastille la change en
     * « Retirer le kit ? », le 2e clic dans les 4 s retire le kit.
     */
    retirerKitConfirme: function (grid, kitId) {
        const me = this;
        if (me.kitARetirer && me.kitARetirer.id === kitId && Date.now() - me.kitARetirer.a < 4000) {
            me.kitARetirer = null;
            me.appelKit('../api/v1/vente/kit/' + encodeURIComponent(kitId) + '/retirer');
            return;
        }
        me.kitARetirer = {id: kitId, a: Date.now()};
        grid.getView().refresh();
        Ext.defer(function () {
            if (me.kitARetirer && me.kitARetirer.id === kitId && Date.now() - me.kitARetirer.a >= 4000) {
                me.kitARetirer = null;
                if (grid && !grid.isDestroyed) {
                    grid.getView().refresh();
                }
            }
        }, 4100);
    },
    typeReglementSelectEvent: function (field) {
        const me = this;
        const value = field.getValue().trim();
        // Garde-fou : aucun produit dans la vente → on refuse le choix du
        // mode et on revient à la valeur précédente (évite tout plantage)
        if (!me.getCurrent() && value !== '1') {
            field.setValue(me._appliedTypeReglement || '1');
            Ext.MessageBox.show({
                title: 'Message',
                width: 550,
                msg: 'Veuillez ajouter des produits à la vente avant de choisir le mode de règlement',
                buttons: Ext.MessageBox.OK,
                icon: Ext.MessageBox.WARNING,
                fn: function (buttonId) {
                    if (buttonId === "ok") {
                        me.getVnoproduitCombo().focus(true, 100);
                    }
                }
            });
            return;
        }
        /* Point 9 : un mode cree depuis le menu « modes de reglement » alors que la vente etait
         * deja ouverte n'est dans aucun des deux classements charges au demarrage. Sans cette
         * relecture il tombait dans la branche « autre mode », donc sans parcours client ni
         * comportement mobile : rien ne se passait a la selection, et le client n'etait reclame
         * qu'a la validation. On relit une seule fois par selection, puis on rejoue le choix. */
        if (!me._classementRelu && !me.modeClasse(value)) {
            me._classementRelu = true;
            me.rafraichirClassementModes(function () {
                if (field.destroyed) {
                    me._classementRelu = false;
                    return;
                }
                me.typeReglementSelectEvent(field);
                me._classementRelu = false;
            });
            return;
        }
        me.resetExtraModeCmp();
        // Si le net n'est pas encore calculé (produits ajoutés sans passer
        // par AFFICHER NET), on le calcule automatiquement puis on réapplique
        // le mode choisi — comptant ET assurance/carnet. _skipAutoNet évite
        // de boucler à la ré-entrée si le calcul est impossible.
        const typeVenteCourant = me.getSafeComboValue('getTypeVenteCombo', '1');
        if (me.getCurrent() && (me.toRecalculate || !me.netAmountToPay) && !me._skipAutoNet) {
            const reApply = function () {
                me._skipAutoNet = true;
                me.typeReglementSelectEvent(field);
                me._skipAutoNet = false;
            };
            if (typeVenteCourant === '1') {
                me.autoComputeNetVno(reApply);
                return;
            }
            if (typeVenteCourant === '2' || typeVenteCourant === '3') {
                me.autoComputeNetAssurance(reApply);
                return;
            }
        }
        // Mode en place avant cette sélection : point de retour du rollback
        me._previousTypeReglement = me._appliedTypeReglement || '1';
        // Cette sélection va-t-elle ouvrir la fenêtre « client lié » ? Si oui
        // et que l'utilisateur clique Annuler, on défera tout (rollback).
        me._pendingModeNeedsClient = Ext.isEmpty(me.getClient()) && me.modeExigeClient(value);
        if (value === '1') {
            me.getMontantRecu().enable();
            me.getMontantRecu().setReadOnly(false);
            me.showAndHideCbInfos(value);

        } else if (value === '4') {
            me.getMontantRecu().enable();
            me.showAndHideInfosStandardClient(true);
            me.getMontantRecu().setReadOnly(false);
            me.getCbContainer().hide();
        } else if (me.isMobileMode(value)) {
            me.handleMobileMoney();
        } else {
            if (value === '2' || value === '3' || value === '6') {
                me.showAndHideInfosStandardClient(true);
                me.showAndHideCbInfos(value);
                if (me.getNetAmountToPay()) {
                    me.getMontantRecu().setValue(me.getNetAmountToPay().montantNet);
                }
                me.getMontantRecu().disable();

            } else if (me.modeExigeClient(value)) {
                /* Mode de reglement configure comme exigeant un client, sans etre l'un des quatre
                 * types historiques : il ouvre le meme parcours client, mais sans la zone cheque /
                 * carte bancaire, qui ne le concerne pas. */
                me.showAndHideInfosStandardClient(true);
                me.getCbContainer().hide();
                if (me.getNetAmountToPay()) {
                    me.getMontantRecu().setValue(me.getNetAmountToPay().montantNet);
                }
                me.getMontantRecu().setReadOnly(true);
                if (value === me.MODE_POINTS_FIDELITE) {
                    me.verifierPointsFidelite();
                }
            } else {
                me.getMontantRecu().setValue(0);
                me.getMontantRecu().setReadOnly(false);
                me.getMontantRecu().focus(true);
            }

        }
        // Mode réellement appliqué : sert de point de retour au garde-fou
        // « sans produit » et au rollback du bouton Annuler (fenêtre client)
        me._appliedTypeReglement = value;
        me.refreshBtnClientComptant();
    }
    ,
    // Utilitaire: focus + sélection du texte sur Montant Reçu
    focusSelectMontantRecu: function () {
        const me = this;
        const field = me.getMontantRecu ? me.getMontantRecu() : null;
        if (!field) {
            return;
        }
        field.focus(false, 50);
        Ext.defer(function () {
            try {
                if (field.selectText) {
                    field.selectText();
                } else if (field.inputEl && field.inputEl.dom) {
                    field.inputEl.dom.select();
                }
            } catch (e) {
            }
        }, 80);
    },

    // Utilitaire: après un "Annuler" sur une alerte de sécurité, on empêche toute boucle
    // tant que l'utilisateur n'a pas modifié la valeur du champ.
    // - bloque la validation
    // - garde le focus + sélection
    blockMontantRecuUntilChange: function (rawValue, message) {
        const me = this;
        const field = me.getMontantRecu ? me.getMontantRecu() : null;
        if (!field) {
            return;
        }
        field._blockedSecurityValue = String(rawValue || '');
        if (message) {
            try {
                field.markInvalid(message);
            } catch (e) {
            }
        }
        if (me.getVnobtnCloture) {
            try {
                me.getVnobtnCloture().disable();
            } catch (e) {
            }
        }
        me.focusSelectMontantRecu();
    },

    // Utilitaire: mettre le focus par défaut sur le bouton "Annuler" (NO) d'une MessageBox
    // Objectif: si l'utilisateur appuie sur Entrée par erreur => on annule toujours.
    focusMsgBoxCancelButton: function () {
        Ext.defer(function () {
            try {
                const dlg = Ext.Msg.getDialog ? Ext.Msg.getDialog() : null;
                // Ext.MessageBox expose souvent getButton('no') (plus fiable que query itemId)
                const btn = dlg && dlg.getButton ? (dlg.getButton('no') || dlg.getButton('cancel')) : null;
                const btnFallback = !btn && dlg ? (dlg.down('button[itemId=no]') || dlg.down('button[itemId=cancel]')) : null;
                const target = btn || btnFallback;
                if (target) {
                    target.focus();
                    if (target.el && target.el.dom) {
                        target.el.dom.focus();
                    }
                }
            } catch (e) {
            }
        }, 120);
    },

    // Wrapper: contrôle anti-scan + confirmation à 5 chiffres

    /*
     * Gels du 11/12 (capitale, caisse2) : une rafale de frappes dans « montant recu » (douchette, 34 ms par touche)
     * relancait le calcul trois fois par touche (change, input, keyup), chacun suivi d'une mise en page : 43 touches
     * attendaient plus d'une seconde, et l'alerte « monnaie anormalement elevee », ouverte au milieu de la rafale,
     * recevait les touches suivantes. Les frappes rapprochees (moins de DELAI_RAFALE_MONTANT ms) sont regroupees : le
     * calcul est fait a la premiere, puis une fois a la fin de la rafale, sur la valeur finale. Une meme saisie, avec le
     * meme net et les memes confirmations, n'est pas recalculee (trois evenements par touche). Entree, la sortie du champ
     * et la cloture calculent d'abord le montant en attente.
     */
    DELAI_RAFALE_MONTANT: 60,
    montantRecuFrappe: function (field) {
        const me = this;
        if (!field || field.isDestroyed || field.destroyed) {
            return;
        }
        const maintenant = Date.now(), precedente = me._montantRecuFrappeA || 0;
        me._montantRecuFrappeA = maintenant;
        if (me._montantRecuMinuteur) {
            clearTimeout(me._montantRecuMinuteur);
            me._montantRecuMinuteur = null;
        }
        /* champ vide : toujours traite tout de suite (il leve le blocage d'une alerte annulee ; retour de Codex du
           12/12 : un effacement suivi d'un collage dans la foulee ne doit pas sauter cette etape) */
        const vide = String(field.getRawValue() || '').replace(/\D/g, '') === '';
        if (!vide && maintenant - precedente < me.DELAI_RAFALE_MONTANT) {
            me._montantRecuEnAttente = field;
            me._montantRecuMinuteur = setTimeout(function () {
                me.montantRecuSansAttente();
            }, me.DELAI_RAFALE_MONTANT);
            return;
        }
        me._montantRecuEnAttente = null;
        me.montantRecuTraiter(field);
    },
    montantRecuSansAttente: function () {
        const me = this, field = me._montantRecuEnAttente;
        if (me._montantRecuMinuteur) {
            clearTimeout(me._montantRecuMinuteur);
            me._montantRecuMinuteur = null;
        }
        me._montantRecuEnAttente = null;
        if (field && !field.isDestroyed && !field.destroyed) {
            me.montantRecuTraiter(field);
        }
    },
    montantRecuTraiter: function (field) {
        const me = this;
        const data = me.getNetAmountToPay ? me.getNetAmountToPay() : null;
        const extra = me.getMontantExtra ? me.getMontantExtra() : null;
        const typeRegle = me.getVnotypeReglement && me.getVnotypeReglement() ? me.getVnotypeReglement().getValue() : null;
        const cle = [me.current ? me.current.lgPREENREGISTREMENTID : '', String(field.getRawValue()), data ? data.montantNet : 'aucun', typeRegle, me.getExtraModeReglementId ? me.getExtraModeReglementId() : '',
            extra ? extra.getValue() : '', me.extraModeManualAmount === true, me._changeConfirmedForValue, field._confirmedMaxDigitsValue, field._blockedSecurityValue].join('|');
        if (cle === me._montantRecuCle && field === me._montantRecuChamp) {
            return; // meme saisie, meme net, memes confirmations : rien a refaire
        }
        me._montantRecuCle = cle;
        me._montantRecuChamp = field;
        me.montantRecuChangeListener(field, field.getValue());
    },
    montantRecuChangeListener: function (field, value, options) {
        const me = this;

        // Normalise la saisie (ne garde que les chiffres)
        const raw = String(field.getValue() || '').replace(/\D/g, '');
        const digits = raw.length;

        // Vide => laisse la logique existante gérer (désactivation etc.)
        if (digits === 0) {
            field.clearInvalid();
            field._confirmedMaxDigitsValue = null;
            field._blockedSecurityValue = null;
            return me.montantRecuChangeCore(field, value, options);
        }

        // Fractionnement mobile : plafond ABSOLU au net à payer, appliqué avant
        // toute autre voie (anti-scan, confirmations...) — pas de monnaie sur
        // mobile, seul un retour en espèces permet de dépasser
        if (me.getExtraModeReglementId() && me.isMobileMode(me.getVnotypeReglement().getValue())) {
            const dataSplit = me.getNetAmountToPay ? me.getNetAmountToPay() : null;
            const netSplit = dataSplit && dataSplit.montantNet != null ? parseInt(dataSplit.montantNet, 10) : 0;
            if (netSplit > 0 && (parseInt(raw, 10) || 0) > netSplit) {
                field.setValue(netSplit); // re-déclenche le change avec la valeur plafonnée
                return;
            }
        }

        // Si l'utilisateur a cliqué "Annuler" sur une alerte de sécurité,
        // on ne relance aucune popup tant que la valeur n'a pas changé.
        if (field._blockedSecurityValue && String(field._blockedSecurityValue) === raw) {
            return;
        } else if (field._blockedSecurityValue && String(field._blockedSecurityValue) !== raw) {
            field._blockedSecurityValue = null;
        }

        // Blocage net si > max digits (probable scan code-barres)
        if (digits > me.antiBarcodeMaxDigits) {
            field.markInvalid('Quantité trop grande ! (Code barre scanné ?)');
            if (me.getVnobtnCloture) {
                me.getVnobtnCloture().disable();
            }
            return;
        }

        // 5 digits atteint => demander confirmation (uniquement si la saisie dépasse le montant de la vente)
        const data = me.getNetAmountToPay ? me.getNetAmountToPay() : null;
        const netTopay = data && data.montantNet != null ? parseInt(data.montantNet, 10) : 0;
        const numericValue = parseInt(raw, 10) || 0;
        const exceedsSaleAmount = netTopay > 0 && numericValue > netTopay;

        // ✅ Protection "monnaie à rendre" : si la monnaie dépasse le seuil -> quasi certain scan/erreur
        const monnaieARendre = (netTopay > 0 && numericValue > netTopay) ? (numericValue - netTopay) : 0;
        if (field && monnaieARendre > me.maxChangeAllowed && me._changeConfirmedForValue !== raw) {
            Ext.Msg.show({
                title: 'Alerte',
                msg: '⚠️ Monnaie à rendre anormalement élevée : ' + monnaieARendre + ' (seuil ' + me.maxChangeAllowed + ').\n' +
                        'Montant reçu : ' + raw + ' / Montant vente : ' + netTopay + '.\n' +
                        'Probable scan ou erreur de saisie. Confirmez-vous ?',
                buttons: Ext.Msg.YESNO,
                icon: Ext.Msg.ERROR,
                defaultFocus: 'no',
                buttonText: {yes: 'Confirmer quand même', no: 'Annuler'},
                fn: function (btn) {
                    if (btn === 'yes') {
                        me._changeConfirmedForValue = raw;
                        // Ne pas relancer automatiquement ici (évite boucle de confirmations)
                        me.focusSelectMontantRecu();
                    } else {
                        me._changeConfirmedForValue = null;
                        me.blockMontantRecuUntilChange(raw, 'Saisie annulée. Corrigez le montant reçu.');
                    }
                }
            });
            me.focusMsgBoxCancelButton(); // focus par défaut sur Annuler
            return;
        }

        if (me.confirmAtMaxDigits
                && digits === me.antiBarcodeMaxDigits
                && exceedsSaleAmount
                && field._confirmedMaxDigitsValue !== raw) {
            Ext.Msg.show({
                title: 'Confirmation',
                msg: '⚠️ Montant à 5 chiffres détecté (' + raw + ') et supérieur au montant de la vente (' + netTopay + '). Confirmez-vous ?',
                buttons: Ext.Msg.YESNO,
                icon: Ext.Msg.WARNING,
                defaultFocus: 'no',
                buttonText: {yes: 'Confirmer quand même', no: 'Annuler'},
                fn: function (btn) {
                    if (btn === 'yes') {
                        field._confirmedMaxDigitsValue = raw;
                        field.clearInvalid();
                        // relance la logique existante après confirmation
                        me.montantRecuChangeCore(field, value, options);
                        me.focusSelectMontantRecu();
                    } else {
                        // Pas confirmé => on laisse la valeur pour correction, et on reposera la question si nécessaire
                        field._confirmedMaxDigitsValue = null;
                        me.blockMontantRecuUntilChange(raw, 'Saisie annulée. Corrigez le montant reçu.');
                    }
                }
            });
            me.focusMsgBoxCancelButton(); // focus par défaut sur Annuler
            return;
        }

        // OK => continue
        field.clearInvalid();
        return me.montantRecuChangeCore(field, value, options);
    },

    montantRecuChangeCore: function (field, value, options) {
        const me = this, typeRegle = me.getVnotypeReglement().getValue();
        const montantRecu = parseInt(field.getValue());
        const data = me.getNetAmountToPay();
        // Fractionnement mobile : pas de monnaie possible, la saisie est
        // plafonnée au net à payer (on répartit entre 2 modes, sans dépasser)
        if (me.getExtraModeReglementId() && me.isMobileMode(typeRegle) && data) {
            const netTopay = parseInt(data.montantNet);
            if (montantRecu > netTopay) {
                field.setValue(netTopay); // re-déclenche le change avec la valeur plafonnée
                return;
            }
        }
        if (me.getExtraModeReglementId()) {
            me.handleExtraAmountInputValue();
            const montantExtra = me.getMontantExtra();
            let montantExtraValue = 0;
            if (montantExtra) {
                montantExtraValue = parseInt(montantExtra.getValue());
            }
            const totalSaisie = montantRecu + montantExtraValue;
            me.montantRecuHandler(me, typeRegle, totalSaisie, data);
        } else {
            me.montantRecuHandler(me, typeRegle, montantRecu, data);
        }

    },
    /* gels du 11/12 : valeur et etat du bouton changes seulement s'ils different (chaque changement relance une mise en page) */
    poserSiChange: function (champ, valeur) {
        if (champ && String(champ.getValue()) !== String(valeur)) {
            champ.setValue(valeur);
        }
    },
    activerCloture: function (actif) {
        const b = this.getVnobtnCloture();
        if (b && b.isDisabled() === actif) {
            b.setDisabled(!actif);
        }
    },
    montantRecuHandler: function (me, typeRegle, montantRecu, data) {

        let vnomontantRemise = me.getMonnaie();

        let monnais = 0;
        if (montantRecu > 0) {
            if (!data) {
                // Aucun net a payer calcule (vente encore vide, ou recalcul en cours) : on ne peut
                // ni rendre la monnaie ni autoriser la cloture. Sans cette garde, chaque frappe
                // dans MONTANT RECU levait « data is null » (vu en officine dans le log support).
                return;
            }
            let netTopay = data.montantNet;
            me.activerCloture(true);
            monnais = (montantRecu > netTopay) ? montantRecu - netTopay : 0;
            me.poserSiChange(vnomontantRemise, monnais);
        } else if (montantRecu === 0) {
            me.poserSiChange(vnomontantRemise, 0);
            me.activerCloture(typeRegle === '4');
        }
        me.majVoletTicketMonnaie(typeRegle, monnais);
    }
    ,
    /* ---------------------------------------------------------------- ticket monnaie (lot 3)
     * Lecture unique du parametre a l'ouverture de l'ecran : la vente ordinaire n'envoie aucune requete de plus. Le
     * serveur refait tous les controles (parametre, especes seules, plafonds, approbation). */
    /* ---------------------------------------------------------------- code de transaction mobile money
     * Suite du plan du 27/12, point 3 : KEY_CODE_TRANSACTION_MOBILE a 1, les 4 derniers caracteres du numero de
     * transaction sont demandes pour chaque part payee par mobile money. A 0, rien n'apparait. Une vente deja payee par
     * mobile money (borne) prend la fin de la reference recue de l'operateur. */
    codeMobileActif: false,
    lireParamCodeMobile: function () {
        const me = this;
        me.codeMobileActif = false;
        Ext.Ajax.request({
            method: 'GET', url: '../api/v1/app-params/value/KEY_CODE_TRANSACTION_MOBILE',
            success: function (response) {
                const r = Ext.JSON.decode(response.responseText, true) || {};
                me.codeMobileActif = r.success === true && String(r.data).trim() === '1';
                me.majCodesMobile();
            }
        });
    },
    codeMobileCmp: function (itemId) {
        const c = Ext.ComponentQuery.query('doventemanager #contenu #' + itemId)[0];
        return c && !c.isDestroyed ? c : null;
    },
    /* chiffres et lettres seulement ; numero complet colle : ses 4 derniers ; 5e caractere tape : ignore */
    codeMobileNettoye: function (saisie, avant) {
        const s = String(saisie || '').replace(/[^0-9A-Za-z]/g, '').toUpperCase();
        if (s.length <= 4) {
            return s;
        }
        return s.length === 5 && avant && avant.length === 4 && s.indexOf(avant) === 0 ? avant : s.slice(-4);
    },
    /* seulement pour le mode de l'operateur qui a encaisse : l'autre part mobile a son propre numero */
    codeMobileDejaRecu: function (mode) {
        const pm = this.paiementMobileVente;
        const code = pm && String(pm.typeReglement) === String(mode) ? this.codeMobileNettoye(pm.referenceFournisseur) : '';
        return code.length === 4 ? code : null;
    },
    /* montre un champ par mode mobile engage ; un changement d'operateur vide le code deja saisi */
    majCodesMobile: function () {
        const me = this, zone = me.codeMobileCmp('codesMobile');
        if (!zone) {
            return;
        }
        const principal = me.getSafeComboValue('getVnotypeReglement', '1'), extra = me.extraModeReglementId;
        const actif = me.codeMobileActif;
        const combo = me.getVnotypeReglement(), choix = combo && combo.findRecordByValue ? combo.findRecordByValue(principal) : null;
        const poser = function (itemId, mode, libelle) {
            const champ = me.codeMobileCmp(itemId), visible = !!(actif && mode && me.isMobileMode(mode) && !me.codeMobileDejaRecu(mode));
            if ((champ._mode || null) !== (visible ? mode : null)) {
                champ._mode = visible ? mode : null;
                champ.setValue('');
                champ.clearInvalid();
            }
            if (visible) {
                champ.setFieldLabel('N° ' + Ext.String.htmlEncode(libelle || 'transaction'));
            }
            champ.setVisible(visible);
            return visible;
        };
        const un = poser('codeMobile', principal, choix ? choix.get(combo.displayField) : null);
        const deux = poser('codeMobileExtra', extra, me._extraModeBaseLabel);
        /* cote a cote : « 4 derniers » ne tient pas dans le champ */
        Ext.each(['codeMobile', 'codeMobileExtra'], function (itemId) {
            const champ = me.codeMobileCmp(itemId);
            champ.emptyText = un && deux ? '4 car.' : '4 derniers';
            champ.applyEmptyText();
        });
        const etait = zone.isHidden();
        zone.setVisible(un || deux);
        if (etait !== zone.isHidden() && me._gridFillMode && !me._remiseAZeroEnCours) {
            Ext.defer(function () {
                const grille = me.getVnogrid && me.getVnogrid();
                if (grille && !grille.isDestroyed) {
                    me.fitGridToPanel(grille);
                }
            }, 1);
        }
    },
    /* valeur nettoyee tout de suite : l'evenement change n'arrive que 50 ms apres la derniere touche (douchette) */
    codeMobileSaisi: function (champ) {
        return champ ? this.codeMobileNettoye(champ.getValue(), champ.lastValue) : '';
    },
    onCodeMobileChange: function (champ, valeur, avant) {
        const propre = this.codeMobileNettoye(valeur, avant);
        if (propre !== valeur) {
            champ.setValue(propre);
            return;
        }
        if (propre.length === 4) {
            champ.clearInvalid();
        }
    },
    /* Entree dans le champ : passe a l'autre code s'il manque, sinon termine la vente */
    onCodeMobileKey: function (champ, e) {
        if (e.getKey() !== e.ENTER) {
            return;
        }
        e.stopEvent();
        const autre = this.codeMobileCmp(champ.itemId === 'codeMobile' ? 'codeMobileExtra' : 'codeMobile');
        if (this.codeMobileSaisi(champ).length === 4 && autre && autre.isVisible()
                && this.codeMobileSaisi(autre).length < 4) {
            autre.focus(true, 20);
            return;
        }
        this.doCloture();
    },
    /* Pose le code sur chaque part mobile de la cloture ; faux s'il en manque un (curseur dans le champ). */
    poserCodesMobile: function (param) {
        const me = this;
        let manque = null;
        Ext.each(param.reglements, function (r) {
            if (!me.isMobileMode(r.typeReglement) || !((parseInt(r.montant, 10) || 0) > 0)) {
                return;
            }
            if (!me.codeMobileActif) {
                return;
            }
            const recu = me.codeMobileDejaRecu(r.typeReglement);
            if (recu) {
                r.codeTransaction = recu;
                return;
            }
            const champ = me.codeMobileCmp(r.typeReglement === me.extraModeReglementId ? 'codeMobileExtra' : 'codeMobile');
            const code = me.codeMobileSaisi(champ);
            if (code.length === 4) {
                r.codeTransaction = code;
            } else {
                manque = manque || champ;
            }
        });
        if (!manque) {
            return true;
        }
        me.refusCodeMobile(manque);
        return false;
    },
    refusCodeMobile: function (champ) {
        const message = 'Saisissez les 4 derniers caractères du numéro de transaction.';
        if (champ && champ.isVisible()) {
            champ.markInvalid(message);
            champ.focus(true, 20);
        }
        PrestigeToast.afficher(message, {niveau: 'alerte', titre: 'Paiement mobile money'});
    },
    checkParamTicketMonnaie: function () {
        const me = this;
        me.ticketMonnaieActif = false;
        Ext.Ajax.request({
            method: 'GET', url: '../api/v1/app-params/value/KEY_TICKET_MONNAIE_CREATION_ACTIF',
            success: function (response) {
                const r = Ext.JSON.decode(response.responseText, true) || {};
                me.ticketMonnaieActif = r.success === true && String(r.data).trim() === '1';
            }
        });
        /* lot 6 : sans le reglement par ticket active, aucune requete de plus au choix du client */
        me.ticketMonnaieUtilisationActif = false;
        Ext.Ajax.request({
            method: 'GET', url: '../api/v1/app-params/value/KEY_TICKET_MONNAIE_UTILISATION_ACTIF',
            success: function (response) {
                const r = Ext.JSON.decode(response.responseText, true) || {};
                me.ticketMonnaieUtilisationActif = r.success === true && String(r.data).trim() === '1';
            }
        });
    },
    /* ---------------------------------------------------------------- ticket monnaie (lot 6) : utilisation
     * Bandeau « Monnaie disponible » : tickets en cours du client choisi (D1 : rattaches a ce client), dans
     * l'emplacement. « Utiliser » met min(solde, net) en second mode « Ticket monnaie », comme les points fidelite ;
     * le serveur verrouille et debite les tickets a la cloture. */
    MODE_TICKET_MONNAIE: '21',
    majTicketsMonnaieVente: function () {
        const me = this, zone = Ext.ComponentQuery.query('doventemanager #contenu #ticketMonnaieDispo')[0];
        if (!zone || zone.isDestroyed) {
            return;
        }
        const caseUtiliser = zone.down('#utiliserTicketMonnaie'), client = me.client;
        const clientId = client && client.get ? (client.get('lgCLIENTID') || client.get('id')) : null;
        me.ticketsMonnaieDispo = null;
        if (caseUtiliser.getValue()) {
            caseUtiliser.setValue(false); /* retire la part ticket engagee pour l'ancien client */
        }
        if (!clientId || me.ticketMonnaieUtilisationActif !== true) {
            me.montrerBandeauMonnaie(zone, false);
            return;
        }
        Ext.Ajax.request({
            url: '../api/v1/tickets-monnaie/disponibles', method: 'GET', params: {clientId: clientId},
            success: function (r) {
                const o = Ext.decode(r.responseText, true) || {};
                const actuel = me.client && me.client.get ? (me.client.get('lgCLIENTID') || me.client.get('id')) : null;
                if (zone.isDestroyed || actuel !== clientId) {
                    return; /* un autre client a ete choisi entre-temps */
                }
                if (!o.success || !(o.total > 0)) {
                    me.montrerBandeauMonnaie(zone, false);
                    return;
                }
                me.ticketsMonnaieDispo = o;
                const n = (o.tickets || []).length;
                zone.down('#tmDispoSolde').update('Monnaie disponible : <b>' + Ext.util.Format.number(o.total, '0,000')
                        + '</b> FCFA (' + n + ' ticket' + (n > 1 ? 's' : '') + ' : '
                        + Ext.String.htmlEncode((o.tickets || []).map(function (t) {
                            return t.numero;
                        }).join(', ')) + ')');
                caseUtiliser.setDisabled(!o.utilisable);
                zone.getEl() && zone.getEl().set({'data-qtip': o.utilisable ? 'Régler une partie de la vente avec la monnaie due au client'
                            : Ext.String.htmlEncode(o.motif || '')});
                me.montrerBandeauMonnaie(zone, true);
            }
        });
    },
    /* La grille se rajuste quand le bandeau apparait ou disparait : l'encaissement ne defile pas. */
    montrerBandeauMonnaie: function (zone, oui) {
        const me = this, change = zone.isHidden() === oui;
        zone.setVisible(oui);
        me.majBandeauMonnaie();
        if (change && me._gridFillMode && !me._remiseAZeroEnCours) {
            Ext.defer(function () {
                const grille = me.getVnogrid && me.getVnogrid();
                if (grille && !grille.isDestroyed) {
                    me.fitGridToPanel(grille);
                }
            }, 1);
        }
    },
    /* Retour du 28/12 : le ticket ne complete qu'un paiement en especes. Mobile money, carte ou second mode engage : le
     * solde reste affiche avec « en especes seulement », sans la case « Utiliser » qui serait refusee. */
    majBandeauMonnaie: function () {
        const me = this, zone = me.tmCmp('ticketMonnaieDispo');
        if (!zone || zone.isDestroyed || zone.isHidden()) {
            return;
        }
        const extra = me.getExtraModeReglementId(), caseUtiliser = zone.down('#utiliserTicketMonnaie');
        const possible = caseUtiliser.getValue() || (me.getSafeComboValue('getVnotypeReglement', '1') === '1'
                && (!extra || extra === me.MODE_TICKET_MONNAIE));
        if (caseUtiliser.isHidden() === possible) {
            caseUtiliser.setVisible(possible);
            zone.down('#tmDispoEspeces').setVisible(!possible);
        }
    },
    onUtiliserTicketMonnaieChange: function (cb, coche) {
        const me = this;
        if (me._ticketMonnaieAuto) {
            return;
        }
        if (!coche) {
            if (me.getExtraModeReglementId() === me.MODE_TICKET_MONNAIE) {
                me.resetExtraModeCmp();
            }
            return;
        }
        const o = me.ticketsMonnaieDispo, data = me.getNetAmountToPay();
        const net = data ? (parseInt(data.montantNet, 10) || 0) : 0;
        const refus = function (texte) {
            me._ticketMonnaieAuto = true;
            cb.setValue(false);
            me._ticketMonnaieAuto = false;
            if (window.PrestigeToast) {
                PrestigeToast.afficher(texte, {niveau: 'alerte', titre: 'Ticket monnaie'});
            }
        };
        if (!o || !o.utilisable) {
            refus((o && o.motif) || 'Aucun ticket monnaie utilisable pour ce client.');
            return;
        }
        if (me.getTypeVenteCombo().getValue() !== '1') {
            refus('Le ticket monnaie ne règle qu\'une vente au comptant.');
            return;
        }
        if (me.getVnotypeReglement().getValue() !== '1') {
            refus('Choisissez « Espèces » : le ticket complète un paiement en espèces, ou règle seul.');
            return;
        }
        if (!(net > 0)) {
            refus('Ajoutez d\'abord les articles : le net à payer est nul.');
            return;
        }
        if (me.getExtraModeReglementId() && me.getExtraModeReglementId() !== me.MODE_TICKET_MONNAIE) {
            refus('Un second mode de règlement est déjà utilisé.');
            return;
        }
        const montant = Math.min(parseInt(o.total, 10) || 0, net);
        me.onModeReglementSelect({id: me.MODE_TICKET_MONNAIE, libelle: 'Ticket monnaie'});
        const extra = me.getMontantExtra();
        me._extraAutoSetting = true;
        extra.show();
        extra.setValue(montant);
        me._extraAutoSetting = false;
        extra.setReadOnly(true);
        me.extraModeManualAmount = true;
        me.updateExtraModeLockIndicator(true);
        const recu = parseInt(me.getMontantRecu().getValue(), 10) || 0;
        me.montantRecuHandler(me, '1', recu + montant, data);
    },
    tmCmp: function (itemId) {
        return Ext.ComponentQuery.query('doventemanager #contenu #' + itemId)[0];
    },
    ticketMonnaieOuvert: function () {
        const p = this.tmCmp('tmPanneau');
        return !!(p && !p.hidden && this.tmCmp('ticketMonnaieVolet') && !this.tmCmp('ticketMonnaieVolet').hidden);
    },
    /* Le bouton « Monnaie manquante... » n'apparait qu'en especes seules, au comptant ou en assurance (part du client,
     * lot 3b), avec de la monnaie a rendre. */
    majVoletTicketMonnaie: function (typeRegle, monnaie) {
        const me = this, volet = me.tmCmp('ticketMonnaieVolet');
        if (!volet) {
            return;
        }
        const typeVente = me.getTypeVenteCombo && me.getTypeVenteCombo() ? me.getTypeVenteCombo().getValue() : null;
        const possible = me.ticketMonnaieActif === true && String(typeRegle) === '1' && !me.getExtraModeReglementId()
                && (typeVente === '1' || typeVente === '2') && monnaie > 0;
        me.ticketMonnaieDue = possible ? monnaie : 0;
        if (!possible) {
            me.fermerTicketMonnaie();
            volet.hide();
            return;
        }
        volet.show();
        if (me.ticketMonnaieOuvert()) {
            me.tmCmp('tmDue').setValue(monnaie);
            me.majTicketMonnaie();
        }
    },
    /* Ouverture : la part en billets de 1 000 se rend toujours, le ticket ne garde que les pieces (analyse §5 bis). */
    ouvrirTicketMonnaie: function () {
        const me = this, volet = me.tmCmp('ticketMonnaieVolet');
        if (!volet || volet.hidden || !(me.ticketMonnaieDue > 0)) {
            return;
        }
        const due = me.ticketMonnaieDue;
        me.tmCmp('tmPanneau').show();
        me.tmCmp('tmOuvrir').hide();
        me.masquerPourTicketMonnaie(true);
        me.tmCmp('tmDue').setValue(due);
        me.tmCmp('tmRemis').setValue(Math.floor(due / 1000) * 1000);
        me.majTicketMonnaie();
        me.tmCmp('tmRemis').focus(true, 50);
    },
    toutConserverEnTicket: function () {
        const me = this;
        me.tmCmp('tmRemis').setValue(0);
        me.tmCmp('tmRemis').focus(true, 50);
    },
    /* Ticket = due - remis, en direct ; le bouton porte la confirmation : « Valider vente + ticket 350 F ». */
    majTicketMonnaie: function () {
        const me = this;
        if (!me.ticketMonnaieOuvert()) {
            return;
        }
        const due = me.ticketMonnaieDue || 0;
        const remis = parseInt(me.tmCmp('tmRemis').getValue(), 10);
        const valide = !isNaN(remis) && remis >= 0 && remis < due;
        const ticket = valide ? due - remis : 0;
        me.tmCmp('tmTicket').setValue(ticket);
        me.messageTicketMonnaie(remis > due ? 'La monnaie remise dépasse la monnaie due.' : '');
        const bouton = me.getVnobtnCloture();
        if (bouton) {
            bouton.setText(ticket > 0 ? 'Valider vente + ticket ' + Ext.util.Format.number(ticket, '0,000.') + ' F'
                    : 'TERMINER LA VENTE');
        }
    },
    messageTicketMonnaie: function (texte) {
        const m = this.tmCmp('tmMessage');
        if (m) {
            m.update(Ext.String.htmlEncode(texte || ''));
            m.setVisible(!!texte);
        }
    },
    onTicketMonnaieKey: function (field, e) {
        const me = this;
        if (e.getKey() === e.ESC) {
            e.stopEvent();
            me.annulerTicketMonnaie();
        } else if (e.getKey() === e.ENTER) {
            e.stopEvent();
            me.doCloture();
        }
    },
    annulerTicketMonnaie: function () {
        const me = this;
        me.fermerTicketMonnaie();
        me.getMontantRecu().focus(true, 50);
    },
    /* Replie le volet : la vente redevient ordinaire. Le badge et le code PIN du responsable sont toujours effaces. */
    fermerTicketMonnaie: function () {
        const me = this, panneau = me.tmCmp('tmPanneau');
        /* Deja replie : rien a remettre (ses champs l'ont ete a la fermeture, seul ouvrirTicketMonnaie le deplie).
         * Gels du 10/12 (moaye, capitale) : appele a chaque touche du montant recu, meme ticket monnaie inactif, il
         * relancait 6 mises en page de tout l'ecran par touche (jusqu'a 1,3 s sur la caisse). */
        if (!panneau || panneau.hidden) {
            return;
        }
        panneau.hide();
        me.tmCmp('tmOuvrir').show();
        me.masquerPourTicketMonnaie(false);
        me.tmCmp('tmRemis').setValue(0);
        me.tmCmp('tmTicket').setValue(0);
        me.tmCmp('tmApprobBadge').setValue('');
        me.tmCmp('tmApprobPin').setValue('');
        me.afficherApprobationTicketMonnaie(false);
        me.messageTicketMonnaie('');
        const bouton = me.getVnobtnCloture();
        if (bouton) {
            bouton.setText('TERMINER LA VENTE');
        }
    },
    /* Ajoute la monnaie remise (et l'approbation) a la cloture ; null si le volet est ferme ou invalide. */
    paramTicketMonnaie: function (param) {
        const me = this;
        if (!me.ticketMonnaieOuvert()) {
            return null;
        }
        const due = me.ticketMonnaieDue || 0;
        const remis = parseInt(me.tmCmp('tmRemis').getValue(), 10);
        if (isNaN(remis) || remis < 0 || remis >= due) {
            me.messageTicketMonnaie(remis >= due ? 'Toute la monnaie est remise : repliez le volet (Échap).'
                    : 'Saisissez la monnaie remise au client.');
            me.tmCmp('tmRemis').focus(true, 50);
            return false;
        }
        param.monnaieRemiseEffective = remis;
        if (!me.tmCmp('tmApprobation').hidden) {
            param.approbateurBadge = me.tmCmp('tmApprobBadge').getValue();
            param.approbateurPin = me.tmCmp('tmApprobPin').getValue();
        }
        return remis;
    },
    /* Refus du serveur : affiche dans le volet, sans fenetre ; au-dela du plafond, demande le responsable. Badge reconnu
     * et code PIN demande : le badge est garde, le curseur va au code. Tout autre refus efface badge et code. */
    refusTicketMonnaie: function (result) {
        const me = this;
        me.messageTicketMonnaie(result.msg);
        me.tmCmp('tmApprobPin').setValue('');
        if (!result.pinRequis) {
            me.tmCmp('tmApprobBadge').setValue('');
        }
        if (result.approbationRequise) {
            me.afficherApprobationTicketMonnaie(true);
            me.tmCmp(result.pinRequis ? 'tmApprobPin' : 'tmApprobBadge').focus(true, 50);
        } else {
            me.tmCmp('tmRemis').focus(true, 50);
        }
    },
    /* Ligne du responsable : « Monnaie due », « Ticket monnaie » et les boutons « Tout en ticket » / « Annuler » lui
     * cedent leur place, pour que le bouton de validation reste visible a 1 280 x 600. Le montant du ticket reste dans
     * ce bouton (« Valider vente + ticket ... F ») ; Echap annule toujours depuis le badge ou le code. */
    afficherApprobationTicketMonnaie: function (visible) {
        const me = this;
        me.tmCmp('tmApprobation').setVisible(visible);
        ['tmDue', 'tmTicket', 'tmBoutons'].forEach(function (id) {
            const c = me.tmCmp(id);
            if (c) {
                c.setVisible(!visible);
            }
        });
    },
    /* Volet ouvert : la ligne MONNAIE (repetee par « Monnaie due ») et « Derniere monnaie » cedent leur place, pour que
     * le bouton de validation reste visible a 1 280 x 600. */
    masquerPourTicketMonnaie: function (ouvert) {
        const me = this;
        ['montantRemis', 'dernierMonnaie'].forEach(function (id) {
            const c = Ext.ComponentQuery.query('doventemanager #contenu #' + id)[0];
            if (c) {
                c.setVisible(!ouvert);
            }
        });
        const dernier = me.tmCmp('tmDernier');
        if (dernier && ouvert) {
            dernier.hide();
        }
    },
    afficherDernierTicketMonnaie: function (ticket) {
        const c = this.tmCmp('tmDernier');
        if (!c) {
            return;
        }
        if (ticket && ticket.numero) {
            c.update('Ticket monnaie ' + Ext.String.htmlEncode(ticket.numero) + ' : '
                    + Ext.util.Format.number(ticket.montant, '0,000.') + ' CFA');
            c.show();
        } else {
            c.update('');
            c.hide();
        }
    },
    updateRemise: function (cmp) {
        const me = this;
        // demande 63, point 3 : « SANS REMISE » choisi = « 0 », la remise de la fiche du client ne revient pas
        let vente = me.getCurrent(), remiseId = cmp.getValue() || '0';
        if (vente) {
            let venteId = vente.lgPREENREGISTREMENTID;
            let data = {"remiseId": remiseId, "venteId": venteId};
            const progress = Ext.MessageBox.wait('Veuillez patienter . . .', 'En cours de traitement!');
            Ext.Ajax.request({
                method: 'POST',
                headers: {'Content-Type': 'application/json'},
                url: '../api/v1/vente/remise',
                params: Ext.JSON.encode(data),
                success: function (response, options) {
                    progress.hide();
                    me.toRecalculate = true;
                    const result = Ext.JSON.decode(response.responseText, true);
                    if (result.success) {
                        me.getVnoproduitCombo()
                                .focus(false, 100, function () {
                                });
                    } else {
                        Ext.Msg.alert("Message", (result && result.msg) || "L'opérateur a échouée");
                    }

                },
                failure: function (response, options) {
                    progress.hide();
                    // demande 63 : refus du droit « Remise sur une vente » (403) : le message du serveur
                    const refus = Ext.JSON.decode(response.responseText, true);
                    Ext.Msg.alert("Message", (refus && refus.msg) || 'server-side failure with status code' + response.status);
                }
            });
        }

    }
    ,

    buildLambdaClientGrid: function () {
        const me = this;
        me.getClientLambdaform().setVisible(false);
        return  {

            xtype: 'grid',
            itemId: 'lambdaClientGrid',
            selModel: {
                selType: 'rowmodel',
                mode: 'SINGLE'
            },
            store: Ext.create('Ext.data.Store', {
                autoLoad: false,
                pageSize: null,
                model: 'testextjs.model.caisse.ClientLambda',
                proxy: {
                    type: 'ajax',
                    url: '../api/v1/client/lambda',
                    reader: {
                        type: 'json',
                        root: 'data',
                        totalProperty: 'total'
                    }
                }

            }),
            height: 'auto',
            minHeight: 250,
            columns: [
                {
                    text: '#',
                    width: 45,
                    dataIndex: 'lgCLIENTID',
                    hidden: true

                },
                {
                    xtype: 'rownumberer',
                    text: 'LG',
                    width: 45,
                    sortable: true
                }, {
                    text: 'Nom',
                    flex: 1,
                    sortable: true,
                    dataIndex: 'strFIRSTNAME'
                }, {
                    header: 'Prénom(s)',
                    dataIndex: 'strLASTNAME',
                    flex: 1

                },
                {
                    header: 'Téléphone',
                    dataIndex: 'strADRESSE',
                    flex: 1

                },
                {
                    header: 'E-mail',
                    dataIndex: 'email',
                    flex: 1

                },
                {
                    xtype: 'actioncolumn',
                    width: 30,
                    sortable: false,
                    menuDisabled: true,
                    items: [
                        {
                            icon: 'resources/images/icons/add16.gif',
                            tooltip: 'Ajouter',
                            scope: this

                        }]
                }],
            dockedItems: [

                {
                    xtype: 'toolbar',
                    dock: 'top',
                    ui: 'footer',
                    items: [
                        {
                            xtype: 'textfield',
                            itemId: 'queryClientLambda',
                            rechercheSansSigne: true, // plan du 11/12, point 4 : ni espace, ni - * + en tete
                            emptyText: 'Rechercher un client (2 caractères)',
                            /* retour du 30/11 : le champ prend la place qui reste ; a 55 % de la largeur, il poussait
                               « Nouveau client » hors de la fenetre (barre a defilement) */
                            flex: 1,
                            minWidth: 180,
                            height: 45,
                            enableKeyEvents: true
                        },
                        /* retour du 30/11 : recherche toujours « contient » (correctifs-affichage.js), plus de choix */
                        '-', {
                            text: 'rechercher',
                            tooltip: 'rechercher',
                            scope: this,
                            itemId: 'btnRechercheLambda',
                            iconCls: 'searchicon'

                        },
                        '-', {
                            text: 'Nouveau client',
                            scope: this,
                            itemId: 'btnAddNewLambda',
                            icon: 'resources/images/icons/add16.gif'

                        }
                    ]
                }
            ]


        };

    },
    /*
     * Ouvre la fenêtre « client lié » en mode recherche avec le focus
     * directement dans le champ de saisie : la caissière tape le nom
     * sans avoir à cliquer dans le champ.
     */
    /*
     * Volet « selection rapide » mobile money (lot 3, option A validee) : quand un
     * mode mobile est choisi, la fenetre client s'ouvre avec, au-dessus du volet de
     * recherche habituel, une tuile par client mobile money parametre sur la fiche
     * du mode de reglement. La tuile du mode choisi passe en premier, en evidence.
     * Un clic attache le client et ferme la fenetre — le volet normal reste la
     * pour creer/chercher un vrai client.
     */
    ajouterSelectionRapideMobileMoney: function (win) {
        const me = this;
        const modeCourant = me.getSafeComboValue('getVnotypeReglement', '1');
        // Le volet vaut pour un mode mobile PRINCIPAL, et aussi (retour lot 3,
        // point 3) pour le fractionnement « especes + autre mode » : la fenetre
        // client s'ouvre alors juste avant que extraModeReglementId ne soit posé,
        // d'ou l'evaluation differee dans la reponse du serveur.
        if (!me.isMobileMode(modeCourant) && modeCourant !== '1') {
            return;
        }
        Ext.Ajax.request({
            method: 'GET',
            url: '../api/v1/modereglement/clients-mobile-money',
            success: function (response) {
                const result = Ext.JSON.decode(response.responseText, true);
                if (!result || !result.data || !result.data.length || win.destroyed) {
                    return;
                }
                // Contexte au moment de l'affichage : mobile principal, ou second mode
                // engagé sur une vente en especes. Sinon, pas de volet.
                const contexteExtra = (modeCourant === '1' && !!me.extraModeReglementId);
                if (!me.isMobileMode(modeCourant) && !contexteExtra) {
                    return;
                }
                const modeEnAvant = contexteExtra ? me.extraModeReglementId : modeCourant;
                const clients = result.data.slice();
                // la tuile du mode choisi d'abord, en evidence
                clients.sort(function (a, b) {
                    const pa = (a.typeReglementId === modeEnAvant) ? 0 : 1;
                    const pb = (b.typeReglementId === modeEnAvant) ? 0 : 1;
                    return pa !== pb ? pa - pb : String(a.modeLibelle).localeCompare(String(b.modeLibelle));
                });
                const boutons = clients.map(function (c) {
                    const enAvant = c.typeReglementId === modeEnAvant;
                    // Logo de l'operateur (resources/images/modes/<LIBELLE>.png) a gauche du libelle ; sans fichier,
                    // l'image ne s'affiche pas et la tuile garde son texte seul.
                    const logo = 'resources/images/modes/' + String(c.modeLibelle || '').normalize('NFD').toUpperCase().replace(/[^A-Z0-9]/g, '') + '.png';
                    return {
                        xtype: 'button',
                        margin: '0 6 6 0',
                        height: 48,
                        text: '<div style="display:flex;align-items:center;gap:8px;">'
                                + '<img src="' + logo + '" alt="" onerror="this.style.display=\'none\'" style="width:34px;height:34px;border-radius:50%;background:#fff;object-fit:cover;"/>'
                                + '<div style="text-align:left;"><div style="font-weight:900;font-size:13px;">' + c.modeLibelle + '</div>'
                                + '<div style="font-size:11px;">' + c.nom + ' ' + c.prenom + '</div></div></div>',
                        style: enAvant
                                ? 'background:#1E8449;border-color:#1E8449;'
                                : 'background:#5D6D7E;border-color:#5D6D7E;',
                        handler: function () {
                            const record = Ext.create('testextjs.model.caisse.ClientLambda', {
                                lgCLIENTID: c.clientId,
                                strFIRSTNAME: c.nom,
                                strLASTNAME: c.prenom,
                                strADRESSE: c.telephone
                            });
                            me.updateClientStandard(record);
                            // Retour lot 3, point 2 : cliquer la tuile d'un AUTRE operateur
                            // bascule le reglement dessus (on a pu se tromper au depart).
                            if (c.typeReglementId === modeEnAvant) {
                                return;
                            }
                            if (contexteExtra) {
                                // second mode : on remplace le mode engagé par celui de la tuile
                                me.onModeReglementSelect({id: c.typeReglementId, libelle: c.modeLibelle});
                            } else {
                                // mode principal : la combo bascule et son etat d'ecran suit
                                const combo = me.getVnotypeReglement();
                                combo.setValue(c.typeReglementId);
                                me.typeReglementSelectEvent(combo);
                            }
                        }
                    };
                });
                /* retour du 30/11 : pas de defilement ; les tuiles passent a la ligne s'il y en a trop pour la largeur,
                   et la fenetre grandit de la hauteur du volet (dans la limite de l'ecran) au lieu de reduire la liste
                   des clients */
                const volet = win.insert(0, {
                    xtype: 'panel',
                    bodyPadding: '8 8 2 8',
                    border: false,
                    title: '<span style="font-size:12px;">SÉLECTION RAPIDE MOBILE MONEY</span>',
                    layout: 'column',
                    style: 'border-bottom:1px solid #d5dee8;',
                    items: boutons
                });
                Ext.defer(function () {
                    if (win.destroyed || win.isDestroyed || !volet.rendered) {
                        return;
                    }
                    const max = Ext.Element.getViewportHeight() - 20;
                    win.setHeight(Math.min(win.getHeight() + volet.getHeight(), max));
                    win.center();
                }, 30);
            }
        });
    },
    openClientLambdaSearchWindow: function () {
        const me = this;
        const win = Ext.create('testextjs.view.vente.user.ClientLambda');
        win.add(me.buildLambdaClientGrid());
        me.ajouterSelectionRapideMobileMoney(win);
        win.show();
        const queryField = win.down('#queryClientLambda');
        if (queryField) {
            queryField.focus(false, 150);
            // Ceinture et bretelles : certains enchaînements asynchrones
            // (calcul du net, listeners du mode) peuvent reprendre le focus
            // après coup — on le réaffirme une fois la poussière retombée.
            Ext.defer(function () {
                if (!queryField.destroyed && !queryField.hasFocus) {
                    queryField.focus();
                }
            }, 450);
        }
    },
    /*
     * Focus sur la zone d'encaissement.
     * Flux espèces + mobile (comptant), part mobile non confirmée : le focus
     * arrive dans le champ mobile pré-rempli avec le complément — la caissière
     * le valide par Entrée (ou le corrige) ; la part est alors verrouillée et
     * le focus revient dans le montant reçu où la saisie des espèces tendues
     * ne recalcule plus que la monnaie.
     * Tous les autres cas (part déjà confirmée, mobile + mobile...) : montant
     * reçu, comme avant — Entrée y valide la vente.
     */
    focusEncaissement: function () {
        const me = this;
        const montantExtra = me.getMontantExtra();
        if (me.getExtraModeReglementId()
                && me.getVnotypeReglement().getValue() === '1'
                && !me.extraModeManualAmount
                && montantExtra && montantExtra.isVisible() && !montantExtra.readOnly) {
            montantExtra.focus(true, 100);
            return;
        }
        me.getMontantRecu().focus(true, 100);
    },
    /*
     * Après une action sur le client (sélection, création, annulation de la
     * fenêtre) : si un second mode de règlement est engagé on revient à
     * l'encaissement, sinon comportement historique (champ produit).
     */
    focusAfterClientAction: function () {
        const me = this;
        if (me.getExtraModeReglementId()) {
            me.focusEncaissement();
        } else {
            me.getVnoproduitCombo().focus(true, 100);
        }
    },
    onCancelClientLambda: function () {
        const me = this;
        me.closeClientLambdaWindow();
        if (me._pendingModeNeedsClient && Ext.isEmpty(me.getClient())) {
            // Annuler pendant un choix de mode nécessitant un client :
            // on défait tout, comme si le mode n'avait jamais été choisi
            me._pendingModeNeedsClient = false;
            me.rollbackModeSelection();
            return;
        }
        me.focusAfterClientAction();
    },
    /*
     * Retour complet à l'état d'avant la sélection du mode de règlement :
     * combo sur le mode précédent, champ complément mobile masqué et
     * reverrouillé, bloc chèque/CB masqué, bloc client masqué si aucun
     * client, montant reçu déverrouillé.
     */
    rollbackModeSelection: function () {
        const me = this;
        const previous = me._previousTypeReglement || '1';
        const combo = me.getVnotypeReglement();
        combo.suspendEvents(false);
        combo.setValue(previous);
        combo.resumeEvents();
        me._appliedTypeReglement = previous;
        me.resetExtraModeCmp();
        me.getCbContainer().hide();
        me.showAndHideInfosStandardClient(false);
        const recu = me.getMontantRecu();
        recu.enable();
        if (previous === '1' || previous === '4' || previous === '6') {
            recu.setReadOnly(false);
        }
        recu.focus(true, 100);
    },
    /*
     * Vente comptant en especes : association FACULTATIVE d'un client standard.
     * Le circuit est celui des autres modes (fenetre ClientLambda, update/client
     * sur la prevente) — on ne fait que l'ouvrir a la demande.
     */
    onBtnClientComptantClick: function () {
        const me = this;
        if (!me.getCurrent()) {
            Ext.MessageBox.show({
                title: 'Message',
                width: 550,
                msg: 'Veuillez ajouter des produits à la vente avant d\'associer un client',
                buttons: Ext.MessageBox.OK,
                icon: Ext.MessageBox.WARNING,
                fn: function (buttonId) {
                    if (buttonId === "ok") {
                        me.getVnoproduitCombo().focus(true, 100);
                    }
                }
            });
            return;
        }
        me.getInfosClientStandard().show();
        /* retour du 04/12 (point 4) : le client choisi par cette fenetre est celui « associe par le bouton » */
        me.associationComptantEnCours = me.getCurrent().lgPREENREGISTREMENTID;
        me.openClientLambdaSearchWindow();
        /* fenetre fermee sans choix (Annuler, Echap, croix) : la marque tombe. Differe : un choix ferme la fenetre
         * juste avant d'envoyer le rattachement, qui doit encore la lire. */
        const fenetre = Ext.ComponentQuery.query('clientLambda')[0];
        if (fenetre) {
            fenetre.on('destroy', function () {
                Ext.defer(function () {
                    me.associationComptantEnCours = null;
                }, 1);
            });
        }
    },
    /*
     * Retour du 04/12 (point 4) : retirer le client associe par le bouton, avant la cloture. Pas de fenetre : premier
     * clic, le bouton passe au rouge « CONFIRMER ? » ; second clic, le retrait (update/client sans client). La vente
     * garde son type, ses lignes et ses montants ; le nom n'est efface de l'ecran qu'apres la reponse du serveur.
     */
    onBtnRetirerClientComptantClick: function (btn) {
        const me = this;
        PrestigeConfirmation.bouton(btn, 'CONFIRMER ?', function () {
            const vente = me.getCurrent();
            if (!vente) {
                return;
            }
            btn.disable();
            Ext.Ajax.request({
                method: 'POST',
                headers: {'Content-Type': 'application/json'},
                url: '../api/v1/vente/update/client',
                params: Ext.JSON.encode({clientId: null, venteId: vente.lgPREENREGISTREMENTID}),
                success: function (response) {
                    btn.enable();
                    const r = Ext.JSON.decode(response.responseText, true) || {};
                    if (r.success) {
                        me.clientComptantVente = null;
                        me.resetClientLambdaInfos();
                        me.refreshBtnClientComptant();
                        me.verifierContreIndications(vente.lgPREENREGISTREMENTID, true); // plus de client (05/12)
                        me.focusAfterClientAction();
                    } else {
                        me.toastVente(r.msg || 'Le client n\'a pas été retiré.');
                    }
                },
                failure: function (response) {
                    btn.enable();
                    me.toastVente('Le client n\'a pas été retiré (erreur ' + response.status + ').');
                }
            });
        });
    },
    /*
     * Le bouton « associer un client » n'a de sens qu'en vente comptant reglée
     * en especes PURES : partout ailleurs (mobile money, cheque/CB/virement,
     * assurance/carnet, ou especes avec un second mode engagé) le client est
     * deja demandé par le mode ou porté par la vente (retour lot 3, point 1).
     */
    refreshBtnClientComptant: function () {
        const me = this;
        me.majCodesMobile();
        me.majBandeauMonnaie();
        const btn = me.getBtnClientComptant();
        if (!btn) {
            return;
        }
        const typeVente = me.getSafeComboValue('getTypeVenteCombo', '1');
        const typeRegle = me.getSafeComboValue('getVnotypeReglement', '1');
        // ... et jamais quand la vente porte deja un client (vente a credit ouverte en
        // modification, client deja associe) : il n'y a plus rien a associer.
        // Retour du 04/12 (point 4) : sauf le client associe par ce bouton a la vente en cours ; le bouton devient
        // « CHANGER LE CLIENT » et « RETIRER » apparait a cote. Les moments ou le bouton apparait ne changent pas.
        const vente = me.getCurrent && me.getCurrent();
        const parBouton = !!me.client && !!vente && me.clientComptantVente === vente.lgPREENREGISTREMENTID;
        const especes = typeVente === '1' && typeRegle === '1' && !me.extraModeReglementId;
        btn.setText(parBouton ? 'CHANGER LE CLIENT' : 'ASSOCIER UN CLIENT');
        btn.setVisible(especes && (!me.client || parBouton));
        const retirer = me.getBtnRetirerClientComptant();
        if (retirer) {
            retirer.setVisible(especes && parBouton);
        }
    },
    /* Retours du 09/10 (6) : mode de reglement « Points fidelite » (le serveur debite les points a la cloture) */
    MODE_POINTS_FIDELITE: '20',
    /*
     * Points du client de la vente : prevenir le caissier tout de suite s'ils ne suffisent pas (le paiement serait
     * refuse a la cloture). Lecture seule.
     */
    verifierPointsFidelite: function () {
        const me = this, client = me.getClient();
        if (Ext.isEmpty(client)) {
            return; /* le choix du client est ouvert : verification apres le choix */
        }
        const clientId = client.get ? (client.get('lgCLIENTID') || client.get('id')) : null;
        if (!clientId) {
            return;
        }
        Ext.Ajax.request({
            url: '../api/v1/fidelite/paiement', method: 'GET', params: {client: clientId},
            success: function (r) {
                const o = Ext.decode(r.responseText, true) || {};
                const net = me.getNetAmountToPay() ? me.getNetAmountToPay().montantNet : 0;
                const fmt = function (v) {
                    return Ext.util.Format.number(v || 0, '0,000');
                };
                me.pointsFidelite = o;
                if (!o.success || !o.utilisable) {
                    Ext.MessageBox.alert('Points fidélité', Ext.String.htmlEncode(o.msg || 'Le client ne peut pas payer avec ses points.'));
                } else if (o.montantMax < net) {
                    Ext.MessageBox.alert('Points fidélité', 'Le client a <b>' + fmt(o.solde) + '</b> point(s), soit <b>' + fmt(o.montantMax) + '</b> FCFA,'
                            + ' pour un net de <b>' + fmt(net) + '</b> FCFA.<br>Pour payer le reste autrement : choisissez « Espèces », saisissez le montant'
                            + ' reçu, puis « Points fidélité » comme second mode pour <b>' + fmt(o.montantMax) + '</b> FCFA au plus.');
                }
            }
        });
    },
    /*
     * Retours du 25/10 (point 2) : client inscrit a la fidelite associe a la vente -> « X points = Y FCFA » et la case
     * « Utiliser ». Lecture seule ; rien n'est debite avant la cloture (le serveur controle le paiement en points).
     */
    majFideliteVente: function () {
        const me = this, zone = Ext.ComponentQuery.query('doventemanager #contenu #fideliteVente')[0];
        if (!zone || zone.isDestroyed) {
            return;
        }
        const caseUtiliser = zone.down('#utiliserPoints'), client = me.client;
        const clientId = client && client.get ? (client.get('lgCLIENTID') || client.get('id')) : null;
        me.fideliteVente = null;
        if (caseUtiliser.getValue()) {
            caseUtiliser.setValue(false); /* retire la part en points engagee pour l'ancien client */
        }
        if (!clientId) {
            zone.hide();
            return;
        }
        Ext.Ajax.request({
            url: '../api/v1/fidelite/paiement', method: 'GET', params: {client: clientId},
            success: function (r) {
                const o = Ext.decode(r.responseText, true) || {};
                const actuel = me.client && me.client.get ? (me.client.get('lgCLIENTID') || me.client.get('id')) : null;
                if (zone.isDestroyed || actuel !== clientId) {
                    return; /* un autre client a ete choisi entre-temps */
                }
                if (!o.success || !o.actif || !o.inscrit || !(o.solde > 0)) {
                    zone.hide();
                    return;
                }
                me.fideliteVente = o;
                const fmt = function (v) {
                    return Ext.util.Format.number(v || 0, '0,000');
                };
                zone.down('#fideliteSolde').update('<span style="color:#17795f">&#9733;</span> <b>' + fmt(o.solde) + '</b> point(s) = <b>'
                        + fmt(o.montantMax || (o.solde * (o.valeurPoint || 0))) + '</b> FCFA');
                caseUtiliser.setDisabled(!o.utilisable);
                zone.getEl() && zone.getEl().set({'data-qtip': o.utilisable ? 'Retirer la valeur des points du net à payer' : Ext.String.htmlEncode(o.msg || '')});
                zone.show();
            }
        });
    },

    /** « Utiliser » : la valeur des points (au plus le net) devient le second mode « Points fidelite ». */
    onUtiliserPointsChange: function (cb, coche) {
        const me = this;
        if (me._fideliteAuto) {
            return;
        }
        if (!coche) {
            if (me.getExtraModeReglementId() === me.MODE_POINTS_FIDELITE) {
                me.resetExtraModeCmp();
            }
            return;
        }
        const o = me.fideliteVente, data = me.getNetAmountToPay();
        const net = data ? (parseInt(data.montantNet, 10) || 0) : 0;
        const refus = function (texte) {
            me._fideliteAuto = true;
            cb.setValue(false);
            me._fideliteAuto = false;
            if (window.PrestigeToast) {
                PrestigeToast.afficher(texte, {niveau: 'alerte', titre: 'Points fidélité'});
            }
        };
        if (!o || !o.utilisable) {
            refus((o && o.msg) || 'Le client ne peut pas payer avec ses points.');
            return;
        }
        if (me.getVnotypeReglement().getValue() !== '1') {
            refus('Choisissez « Espèces » : les points complètent un paiement en espèces.');
            return;
        }
        if (!(net > 0)) {
            refus('Ajoutez d\'abord les articles : le net à payer est nul.');
            return;
        }
        if (me.getExtraModeReglementId() && me.getExtraModeReglementId() !== me.MODE_POINTS_FIDELITE) {
            refus('Un second mode de règlement est déjà utilisé.');
            return;
        }
        const montant = Math.min(parseInt(o.montantMax, 10) || 0, net);
        me.onModeReglementSelect({id: me.MODE_POINTS_FIDELITE, libelle: 'Points fidélité'});
        const extra = me.getMontantExtra();
        me._extraAutoSetting = true;
        extra.show();
        extra.setValue(montant);
        me._extraAutoSetting = false;
        extra.setReadOnly(true);
        me.extraModeManualAmount = true;
        me.updateExtraModeLockIndicator(true);
        const recu = parseInt(me.getMontantRecu().getValue(), 10) || 0;
        me.montantRecuHandler(me, '1', recu + montant, data);
    },

    /** Retours du 10/10 (14) : le bouton suit le client de la vente. */
    majBoutonFicheClient: function () {
        const b = Ext.ComponentQuery.query('doventemanager #btnFicheClient')[0], c = this.client;
        const carte = Ext.ComponentQuery.query('doventemanager #ficheClientAssure')[0];
        const avecClient = !!(c && c.get && c.get('lgCLIENTID'));
        /* retour du 25/11, point 3 : assurance (2) et carnet (3) -> bouton de la carte du client ; comptant -> barre */
        const combo = Ext.ComponentQuery.query('doventemanager #typeVente')[0];
        const type = combo && !combo.isDestroyed ? String(combo.getValue()) : '1';
        const credit = type === '2' || type === '3';
        if (b && !b.isDestroyed) {
            b.setVisible(avecClient && !credit);
        }
        if (carte && !carte.isDestroyed) {
            carte.setVisible(avecClient && credit);
        }
    },

    onFicheClientClick: function (btn) {
        const c = this.client;
        if (c && c.get && c.get('lgCLIENTID')) {
            testextjs.view.serviceclient.ordonnance.FenetreFicheClient.ouvrir(c.get('lgCLIENTID'),
                    Ext.String.trim((c.get('strFIRSTNAME') || '') + ' ' + (c.get('strLASTNAME') || '')),
                    btn && btn.up ? btn.up('panel') : null);
        }
    },

    updateClientStandard: function (record) {
        const me = this;
        me._pendingModeNeedsClient = false; // un client est choisi : plus de rollback
        me.client = record;
        me.getNomClient().setValue(record.get('strFIRSTNAME'));
        me.getPrenomClient().setValue(record.get('strLASTNAME'));
        me.getTelephoneClient().setValue(record.get('strADRESSE'));
        me.closeClientLambdaWindow();
        const progress = me.attenteEcran([me.getNomClient(), me.getPrenomClient()]);
        me.updateVenteClient(record.get('lgCLIENTID'), progress);
    },
    btnAjouterClientLambda: function (grid, rowIndex, colIndex) {
        const me = this;
        const record = grid.getStore().getAt(colIndex);
        me.updateClientStandard(record);
        me.client = record;

    },
    onClientLambdaSpecialKey: function (field, e, options) {
        if (e.getKey() === e.ENTER) {
            const me = this;
            me.registerNewClient();
        }

    },
    updateClientLambdInfos: function () {
        const me = this;
        const client = me.getClient();
        me.getNomClient().setValue(client.get('strFIRSTNAME'));
        me.getPrenomClient().setValue(client.get('strLASTNAME'));
        me.getTelephoneClient().setValue(client.get('strADRESSE'));
    },
    updateVenteClient: function (clientId, progress) {
        const me = this;
        let venteId = me.getCurrent().lgPREENREGISTREMENTID;
        /* retour du 04/12 (point 4) : client choisi depuis « ASSOCIER / CHANGER LE CLIENT » */
        const parBoutonComptant = !!clientId && me.associationComptantEnCours === venteId;
        me.associationComptantEnCours = null;
        Ext.Ajax.request({
            method: 'POST',
            headers: {'Content-Type': 'application/json'},
            url: '../api/v1/vente/update/client',
            params: Ext.JSON.encode({
                "clientId": clientId, "venteId": venteId
            }),
            success: function (response, options) {
                progress.hide();
                const result = Ext.JSON.decode(response.responseText, true);
                if (result.success) {
                    if (parBoutonComptant) {
                        me.clientComptantVente = venteId;
                        me.refreshBtnClientComptant();
                    }
                    me.verifierContreIndications(venteId, !clientId, clientId); // le dossier du nouveau client (05/12)
                    // Retour contextuel : encaissement si un second mode de
                    // règlement est engagé, sinon champ produit (historique)
                    me.focusAfterClientAction();
                    if (me._appliedTypeReglement === me.MODE_POINTS_FIDELITE) {
                        me.verifierPointsFidelite();
                    }

                } else {

                    Ext.MessageBox.show({
                        title: 'Message d\'erreur',
                        width: 550,
                        msg: result.msg,
                        buttons: Ext.MessageBox.OK,
                        icon: Ext.MessageBox.ERROR,
                        fn: function (buttonId) {
                            if (buttonId === "ok") {
                                me.focusAfterClientAction();
                            }
                        }

                    });
                }

            },
            failure: function (response, options) {
                progress.hide();
                Ext.Msg.alert("Message", 'server-side failure with status code' + response.status);
            }

        });
    },
    registerNewClient: function () {
        const me = this, form = me.getClientLambdaform();
        if (form.isValid()) {
            const progress = Ext.MessageBox.wait('Veuillez patienter . . .', 'En cours de traitement!');
            Ext.Ajax.request({
                method: 'POST',
                headers: {'Content-Type': 'application/json'},
                url: '../api/v1/client/add/lambda',
                params: Ext.JSON.encode(form.getValues()),
                success: function (response, options) {
                    const result = Ext.JSON.decode(response.responseText, true);
                    if (result.success) {
                        let clientData = result.data;
                        me._pendingModeNeedsClient = false; // client créé : plus de rollback
                        me.client = new testextjs.model.caisse.ClientLambda(clientData);
                        me.updateClientLambdInfos();
                        me.closeClientLambdaWindow();
                        me.updateVenteClient(clientData.lgCLIENTID, progress);

                    } else {
                        progress.hide();
                        Ext.MessageBox.show({
                            title: 'Message d\'erreur',
                            width: 550,
                            msg: result.msg,
                            buttons: Ext.MessageBox.OK,
                            icon: Ext.MessageBox.ERROR

                        });
                    }

                },
                failure: function (response, options) {
                    progress.hide();
                    Ext.Msg.alert("Message", 'server-side failure with status code' + response.status);
                }

            });
        }

    },
    /* retours du 13/10 (point 11) : « Conseil » choisi a la vente (facultatif) */
    conseilChoisi: function () {
        var c = Ext.ComponentQuery.query('doventemanager #conseil')[0];
        return c && c.getValue() ? c.getValue() : null;
    },
    queryClientLambda: function () {
        /* retour du 30/11 : la recherche differee (frappe) peut partir apres la fermeture de la fenetre client
           (« Annuler » juste apres la saisie) : champ ou grille absents, on ne fait rien */
        const me = this, champ = me.getQueryClientLambda(), grille = me.getLambdaClientGrid();
        const query = champ && !champ.isDestroyed ? champ.getValue() : null;
        if (grille && !grille.isDestroyed && query && query.trim() !== "") {
            grille.getStore().load({
                params: {
                    query: query
                }
            });
        }
    },
    onClientLambdaKey: function (field, e, options) {
        if (e.getKey() === e.ENTER) {
            if (field.getValue() && field.getValue().trim() !== "") {
                const me = this;
                me.queryClientLambda();
            }
        }
    },

    /**
     * Recherche automatique des 2 caracteres saisis dans la fenetre « Ajouter un client a la
     * vente » (mobile money, differe, avoir). Le seuil evite d'interroger le serveur sur une
     * seule lettre, qui ramenerait presque tout le fichier client ; le buffer declare a
     * l'ecoute de l'evenement laisse finir la frappe, pour n'envoyer qu'une requete.
     *
     * En dessous de 2 caracteres on ne fait rien : la grille garde le dernier resultat plutot
     * que de se vider sous les yeux de la caissiere pendant qu'elle corrige sa saisie.
     */
    onQueryClientLambdaKeyUp: function (field, e) {
        if (e.getKey() === e.ENTER) {
            // Deja traite par specialkey : ne pas lancer deux fois la meme recherche.
            return;
        }
        if ((field.getValue() || '').trim().length < 2) {
            return;
        }
        this.queryClientLambda();
    },
    /**
     * Pre-controle du stock vendable avant une modification de quantite en grille. Interroge le serveur
     * (v1/vente/stock-vendable/{produitId}) : si le produit est deconditionnable et que la quantite demandee
     * depasse le stock vendable, affiche le message et retablit la quantite precedente SANS appeler l'update.
     * Dans tous les autres cas (produit non detail, quantite couverte, ou echec du controle), poursuit via
     * onOk() : le flux existant et la barriere serveur restent inchanges.
     */
    /**
     * Rend la main dans le champ quantite de la zone recherche produit, valeur preselectionnee (meme
     * geste que les autres refus de stock de la caisse : focus(true, ...) selectionne le contenu pour
     * une ressaisie immediate).
     */
    redonnerFocusQuantite: function () {
        const me = this;
        const champ = me.getVnoqtyField && me.getVnoqtyField();
        if (champ && champ.focus) {
            champ.focus(true, 100);
        }
    },
    controlerVendableAvantModif: function (produitId, qte, e, onOk) {
        const me = this;
        Ext.Ajax.request({
            method: 'GET',
            headers: {'Content-Type': 'application/json'},
            url: '../api/v1/vente/stock-vendable/' + produitId,
            success: function (response) {
                let r = null;
                try { r = Ext.JSON.decode(response.responseText, true); } catch (ex) { r = null; }
                if (r && r.success === true && r.deconditionnable === true && qte > parseInt(r.stockVendable)) {
                    if (e && e.originalValue !== undefined && e.originalValue !== null) {
                        e.record.set(e.field, e.originalValue);
                    }
                    e.record.commit();
                    me.refresh();
                    me.autoComputeNetAfterChange();
                    Ext.MessageBox.show({
                        title: 'Message d\'erreur',
                        width: 550,
                        msg: 'Stock insuffisant pour ' + (r.libelle || 'ce produit')
                                + ' : plus aucune boîte à déconditionner. Veuillez réduire la quantité.',
                        buttons: Ext.MessageBox.OK,
                        icon: Ext.MessageBox.ERROR,
                        // apres OK : rendre la main dans le champ quantite (zone recherche produit) avec la
                        // valeur preselectionnee, pour que la caissiere ressaisisse directement
                        fn: function (buttonId) {
                            if (buttonId === 'ok') {
                                me.redonnerFocusQuantite();
                            }
                        }
                    });
                    return;
                }
                onOk();
            },
            failure: function () {
                // controle indisponible : ne pas bloquer, laisser le flux normal (la validation serveur protege)
                onOk();
            }
        });
    },
    updateventeOngrid: function (editor, e, url, params) {
        const me = this;
        let record = e.record;
        if (params && me.lignesRetirees && me.lignesRetirees[params.itemId]) {
            // ligne retiree au meme clic (N1, 21/11) : rien a modifier, le retrait relit la vente
            return;
        }
        let stock = parseInt(record.get('intNUMBERAVAILABLE'));
        let boolDECONDITIONNE = parseInt(record.get('boolDECONDITIONNE'));
        let lgFAMILLEID = record.get('lgFAMILLEPARENTID');
        let qte = parseInt(record.get('intQUANTITY'));
        if (boolDECONDITIONNE === 1 && stock < qte) {
            Ext.MessageBox.show({
                title: 'Message d\'erreur',
                width: 550,
                msg: "Stock insuffisant. Voulez-vous faire un déconditionnement ?",
                buttons: Ext.MessageBox.YESNO,
                icon: Ext.MessageBox.WARNING,
                fn: function (buttonId) {
                    if (buttonId === "yes") {
                        Ext.Ajax.request({
                            method: 'GET',
                            headers: {'Content-Type': 'application/json'},
                            url: '../api/v1/vente/search/' + lgFAMILLEID,
                            success: function (response, options) {
                                let result = Ext.JSON.decode(response.responseText, true);
                                if (result.success) {
                                    let produit = result.data;
                                    let qtyDetail = produit.intNUMBERDETAIL, nbreBoite = produit.intNUMBERAVAILABLE;
                                    let stockParent = (nbreBoite * qtyDetail) + stock;
                                    if (qte <= stockParent) {
                                        const progress = me.attenteEcran([me.getVnogrid()]);
                                        Ext.Ajax.request({
                                            method: 'POST',
                                            headers: {'Content-Type': 'application/json'},
                                            url: url,
                                            params: Ext.JSON.encode(params),
                                            success: function (response, options) {
                                                me.toRecalculate = true;
                                                progress.hide();
                                                editor.cancelEdit();
                                                e.record.commit();
                                                let result0 = Ext.JSON.decode(response.responseText, true);
                                                if (result0.success) {
                                                    me.current = result0.data;
                                                    me.getTotalField().setValue(me.getCurrent().intPRICE);

                                                    if (e.field === 'intQUANTITYSERVED' && (parseInt(record.get('intQUANTITYSERVED')) < parseInt(record.get('intQUANTITY')))) {
                                                        if (!me.getClient()) {
                                                            me.showAndHideInfosStandardClient(true);
                                                        }
                                                    }
                                                    me.refresh();
                                                    me.autoComputeNetAfterChange();
                                                }
                                            },
                                            failure: function (response, options) {
                                                me.toRecalculate = true;
                                                editor.cancelEdit();
                                                e.record.commit();
                                                progress.hide();
                                                Ext.Msg.alert("Message", "L'opération a échoué " + response.status);
                                            }

                                        });
                                    } else {

                                        Ext.MessageBox.show({
                                            title: 'Message d\'erreur',
                                            width: 550,
                                            msg: "Le stock est insuffisant",
                                            buttons: Ext.MessageBox.OK,
                                            icon: Ext.MessageBox.ERROR,
                                            fn: function (buttonId) {
                                                if (buttonId === "ok") {
                                                    me.getVnoqtyField().focus(true, 100);
                                                }
                                            }
                                        });

                                    }
                                } else {
                                    Ext.MessageBox.show({
                                        title: 'Message d\'erreur',
                                        width: 550,
                                        msg: "Impossible de poursuivre",
                                        buttons: Ext.MessageBox.OK,
                                        icon: Ext.MessageBox.ERROR,
                                        fn: function (buttonId) {
                                            if (buttonId === "ok") {
                                                me.getVnoqtyField().focus(true, 100);
                                            }
                                        }
                                    });

                                }

                            },
                            failure: function (response, options) {

                                Ext.Msg.alert("Message", 'Un problème avec le serveur');
                                me.getVnoqtyField().focus(true, 100);
                            }
                        });

                    } else {
                        editor.cancelEdit();
                        e.record.commit();
                        me.getVnoqtyField().setValue(1);
                        const comboxProduit = me.getVnoproduitCombo();
                        comboxProduit.clearValue();
                        comboxProduit.setValue(null);
                        me.updateStockField(0);
                        me.getVnoemplacementField().setValue('');
                        me.afficherPeremptionProche(null);
                        me.refresh();


                    }
                }
            });

        } else {
            me.toRecalculate = true;
            const progress = me.attenteEcran([me.getVnogrid()]);
            const envoi = me.envoiVente();
            Ext.Ajax.request({
                method: 'POST',
                headers: {'Content-Type': 'application/json'},
                url: url,
                params: Ext.JSON.encode(params),
                success: function (response, options) {
                    progress.hide();
                    let result = Ext.JSON.decode(response.responseText, true);
                    if (result && result.success && me.reponsePerimee(envoi)) {
                        return; // support du 08/12 : ecran quitte avant la reponse, la modification est enregistree
                    }
                    if (result.success) {
                        e.record.commit();
                        me.current = result.data;

                        me.getTotalField().setValue(me.getCurrent().intPRICE);

                        if (e.field === 'intQUANTITYSERVED' && (parseInt(record.get('intQUANTITYSERVED')) < parseInt(record.get('intQUANTITY')))) {
                            if (!me.getClient()) {
                                me.showAndHideInfosStandardClient(true);
                            }
                        }
                        me.refresh();
                        me.autoComputeNetAfterChange();

                    } else {
                        // Refus metier du serveur (ex. produit detail au-dela du stock vendable : plus aucune
                        // boite a deconditionner) : sans ce traitement, la grille gardait la valeur saisie alors
                        // que la base la refusait, laissant l'ecran incoherent et la vente se validant sur
                        // l'ancienne quantite. On retablit la valeur precedente et on affiche le message du serveur.
                        if (e.originalValue !== undefined && e.originalValue !== null) {
                            e.record.set(e.field, e.originalValue);
                        }
                        e.record.commit();
                        me.refresh();
                        me.autoComputeNetAfterChange();
                        Ext.MessageBox.show({
                            title: 'Message d\'erreur',
                            width: 550,
                            msg: result.msg || 'Modification refusée.',
                            buttons: Ext.MessageBox.OK,
                            icon: Ext.MessageBox.ERROR,
                            fn: function (buttonId) {
                                if (buttonId === 'ok') {
                                    me.redonnerFocusQuantite();
                                }
                            }
                        });
                    }
                },
                failure: function (response, options) {
                    progress.hide();
                    editor.cancelEdit();
                    e.record.commit();
                    Ext.Msg.alert("Message", "L'opération a échoué " + response.status);
                }

            });
        }


    },
    /**
     * Retour du 25/10 : une quantite (demandee ou servie) decimale est refusee des la saisie, avec un message, et la
     * valeur precedente reste en place (au lieu de « L'opération a échoué » renvoye par le serveur). Le texte tape est
     * lu tel quel : « 1.5 » ne devient plus 15.
     */
    controlerQuantiteEntiere: function (editor, e) {
        if (e.field !== 'intQUANTITY' && e.field !== 'intQUANTITYSERVED') {
            return true;
        }
        var champ = e.column && e.column.getEditor ? e.column.getEditor(e.record) : null;
        var brut = String(champ && champ.getRawValue ? champ.getRawValue() : e.value).trim();
        if (brut === '' || /^\d+$/.test(brut)) {
            return true;
        }
        Ext.MessageBox.show({
            title: 'Quantité',
            width: 480,
            msg: 'La quantité doit être un nombre entier : les valeurs décimales (' + Ext.String.htmlEncode(brut)
                    + ') ne sont pas possibles. La quantité précédente (' + e.originalValue + ') est conservée.',
            buttons: Ext.MessageBox.OK,
            icon: Ext.MessageBox.WARNING
        });
        return false;
    },

    /**
     * Journal de Pontmain (17/11) : un prix unitaire decimal tape dans la grille partait au serveur, qui le refusait
     * (« itemPu : un nombre entier est attendu »). Le prix est en francs entiers : un texte qui n'est pas un entier est
     * refuse des la saisie, avis discret sous forme de bandeau (pas de fenetre), le prix precedent reste en place et
     * rien n'est envoye. « 1.500 » n'est pas transforme en 1500 ni en 1,5 : la caissiere retape le prix.
     */
    controlerPrixEntier: function (editor, e) {
        if (e.field !== 'intPRICEUNITAIR') {
            return true;
        }
        var champ = e.column && e.column.getEditor ? e.column.getEditor(e.record) : null;
        var brut = String(champ && champ.getRawValue ? champ.getRawValue() : e.value).replace(/\s/g, '');
        if (brut === '' || /^\d+$/.test(brut)) {
            return true;
        }
        if (window.PrestigeToast) {
            PrestigeToast.afficher('Le prix doit être un nombre entier de francs (« ' + Ext.String.htmlEncode(brut)
                    + ' » refusé). Le prix précédent (' + e.originalValue + ') est conservé.',
                    {titre: 'Prix', niveau: 'alerte', duree: 6000});
        }
        return false;
    },

    onGridEdit: function (editor, e) {
        const me = this;
        me.toRecalculate = true;
        let record = e.record;
        let params = {};
        let url = '../api/v1/vente/update/item/vno';
        /* plan du 27/12, point 6 : quantité baissée puis prix modifié avant le rechargement : la ligne garde l'ancien servi */
        let qteServie = Math.min(parseInt(record.get('intQUANTITYSERVED'), 10) || 0, parseInt(record.get('intQUANTITY'), 10) || 0);
        if (e.field === 'intQUANTITY') {
            if (record.get('promotionPalier')) {
                // promotion « par palier de » : valeur tapee = boites payees ; inchangee, rien a envoyer
                const payees = parseInt(e.value, 10);
                // la grille a deja ecrit la valeur tapee dans la ligne : on compare a la quantite d'origine (payees + offertes)
                const avant = (parseInt(e.originalValue, 10) || 0) - (parseInt(record.get('unitesOffertes'), 10) || 0);
                if (payees === avant) {
                    record.reject();
                    return;
                }
                record.set('intQUANTITY', payees);
            }
            qteServie = record.get('intQUANTITY');
            params = {
                "itemId": record.get('lgPREENREGISTREMENTDETAILID'),
                "itemPu": record.get('intPRICEUNITAIR'),
                "qte": record.get('intQUANTITY'),
                "qteServie": qteServie,
                "produitId": record.get('lgFAMILLEID')
            };
            // Pre-controle du stock vendable AVANT l'appel de modification : pour un produit detail, une
            // quantite au-dela du stock vendable (rayon + boites deconditionnables) est bloquee des la saisie,
            // sans aller-retour d'update. Le controle interroge le serveur (source unique de la regle) ; en cas
            // d'echec de ce pre-controle (reseau, produit non deconditionnable), on retombe sur le flux normal
            // et la barriere serveur de validation reste en place. Zero regression : rien n'est retire.
            me.controlerVendableAvantModif(record.get('lgFAMILLEID'), parseInt(record.get('intQUANTITY')), e,
                    function () { me.updateventeOngrid(editor, e, url, params); });
        } else if (e.field === 'intQUANTITYSERVED') {
            if (parseInt(record.get('intQUANTITYSERVED')) > parseInt(record.get('intQUANTITY'))) {
                editor.cancelEdit();
                record.commit();
                me.refresh();
                Ext.MessageBox.show({
                    title: 'Message d\'erreur',
                    width: 550,
                    msg: 'La quantité servie ne peut pas être supérieure à la quantité demandée',
                    buttons: Ext.MessageBox.OK,
                    icon: Ext.MessageBox.ERROR,
                    fn: function (buttonId) {

                    }
                });
                return false;
            } else {
                // promotion « par palier de » : le serveur attend les boites payees (il ajoute les offertes)
                const offertesPalier = record.get('promotionPalier') ? (parseInt(record.get('unitesOffertes'), 10) || 0) : 0;
                params = {
                    "itemId": record.get('lgPREENREGISTREMENTDETAILID'),
                    "itemPu": record.get('intPRICEUNITAIR'),
                    "qte": record.get('intQUANTITY') - offertesPalier,
                    "qteServie": Math.max(0, qteServie - offertesPalier),
                    "produitId": record.get('lgFAMILLEID')
                };
                me.updateventeOngrid(editor, e, url, params);

            }


        } else if (e.field === 'intPRICEUNITAIR') {
            if (!me.canModifyPu) {
                editor.cancelEdit();
                record.commit();
                me.refresh();
                Ext.MessageBox.show({
                    title: 'Message d\'erreur',
                    width: 550,
                    msg: "Vous n'êts pas autorisé à modifier le prix de vente",
                    buttons: Ext.MessageBox.OK,
                    icon: Ext.MessageBox.ERROR,
                    fn: function (buttonId) {
                        if (buttonId === "ok") {
                            me.getVnoproduitCombo().focus(true, 100);

                        }
                    }
                });

            } else {
                params = {
                    "itemId": record.get('lgPREENREGISTREMENTDETAILID'),
                    "itemPu": record.get('intPRICEUNITAIR'),
                    "qte": record.get('intQUANTITY') - (record.get('promotionPalier') ? (parseInt(record.get('unitesOffertes'), 10) || 0) : 0),
                    "qteServie": Math.max(0, qteServie - (record.get('promotionPalier') ? (parseInt(record.get('unitesOffertes'), 10) || 0) : 0)),
                    "produitId": record.get('lgFAMILLEID')
                };
                me.updateventeOngrid(editor, e, url, params);

            }

        }

    },
    updateComboxFields: function (lgTYPEVENTEID, lgNATUREVENTEID, lgUSERVENDEURID, typeReglementId, lgREMISEID) {
        const me = this;

        // --- Type règlement ---
        const regCmp = me.getVnotypeReglement && me.getVnotypeReglement();
        const _typeReglementId = (typeReglementId ? typeReglementId : '1');
        if (regCmp && !regCmp.destroyed) {
            regCmp.getStore().load({
                scope: me,
                callback: function () {
                    const cmp = me.getVnotypeReglement && me.getVnotypeReglement();
                    if (!cmp || cmp.destroyed) {
                        return;
                    }
                    cmp.setValue(_typeReglementId);
                    me._appliedTypeReglement = _typeReglementId;
                    // setValue ne déclenche pas l'événement select : on
                    // réapplique l'état d'écran du mode restauré (montant
                    // forcé/verrouillé, bloc chèque/CB, bouton mobile...)
                    if (_typeReglementId !== '1' && me.getCurrent()) {
                        me.typeReglementSelectEvent(cmp);
                    }
                    // visibilite du bouton « associer un client » alignee sur le mode restauré
                    me.refreshBtnClientComptant();
                }
            });
        }

        // --- Type vente / Nature vente ---
        const _typeVenteId = (lgTYPEVENTEID ? lgTYPEVENTEID : '1');
        const _natureVenteId = (lgNATUREVENTEID ? lgNATUREVENTEID : '1');

        const typeVenteCmp = me.getTypeVenteCombo && me.getTypeVenteCombo();
        if (typeVenteCmp && !typeVenteCmp.destroyed) {
            typeVenteCmp.getStore().load({
                scope: me,
                callback: function () {
                    const cmp = me.getTypeVenteCombo && me.getTypeVenteCombo();
                    if (!cmp || cmp.destroyed) {
                        return;
                    }
                    cmp.setValue(_typeVenteId);
                }
            });
        }

        const natureCmp = me.getNatureCombo && me.getNatureCombo();
        if (natureCmp && !natureCmp.destroyed) {
            natureCmp.getStore().load({
                scope: me,
                callback: function () {
                    const cmp = me.getNatureCombo && me.getNatureCombo();
                    if (!cmp || cmp.destroyed) {
                        return;
                    }
                    cmp.setValue(_natureVenteId);
                }
            });
        }

        // --- Vendeur ---
        const userCmp = me.getUserCombo && me.getUserCombo();
        if (lgUSERVENDEURID) {
            if (userCmp && !userCmp.destroyed) {
                userCmp.getStore().load({
                    scope: me,
                    callback: function () {
                        const cmp = me.getUserCombo && me.getUserCombo();
                        if (!cmp || cmp.destroyed) {
                            return;
                        }
                        cmp.setValue(lgUSERVENDEURID);
                        /* vendeur repris de la vente : connu meme s'il n'est pas dans la liste (admin exclu) */
                        cmp.vendeurRepris = lgUSERVENDEURID;
                    }
                });
            }
        } else {
            if (userCmp && !userCmp.destroyed) {
                userCmp.clearValue();
                userCmp.setValue(null);
            }
        }

        // --- Remise ---
        const remiseCmp = me.getVnoremise && me.getVnoremise();
        if (lgREMISEID && lgREMISEID !== '0') {
            if (remiseCmp && !remiseCmp.destroyed) {
                remiseCmp.getStore().load({
                    scope: me,
                    callback: function () {
                        const cmp = me.getVnoremise && me.getVnoremise();
                        if (!cmp || cmp.destroyed) {
                            return;
                        }
                        cmp.setValue(lgREMISEID);
                    }
                });
            }
        } else {
            if (remiseCmp && !remiseCmp.destroyed) {
                remiseCmp.clearValue();
                remiseCmp.setValue(null);
            }
        }
    },
    updateAmountFields: function (montantNet, remise, total) {
        const me = this;
        me.getMontantNet().setValue(montantNet);
        me.getVnomontantRemise().setValue(remise);
        me.getTotalField().setValue(total);
    },

    /* demande du 28/10 (point 7) : vente modifiee validee sans aucun changement -> rien n'est enregistre ; on le
     * dit, la copie est retiree et « Ventes terminées » se rouvre avec les criteres de recherche d'avant */
    retourSansChangement: function (msg) {
        const me = this;
        Ext.MessageBox.show({
            title: 'Vente non modifiée',
            width: 420,
            msg: msg || 'Aucun changement détecté, retour à la liste des ventes',
            buttons: Ext.MessageBox.OK,
            icon: Ext.MessageBox.INFO,
            fn: function () {
                const copieId = me.current && me.current.lgPREENREGISTREMENTID;
                const ouvrirListe = function () {
                    me.resetAll();
                    me.versListeApresModification();
                };
                me.libererRappelVente();
                if (!copieId) {
                    ouvrirListe();
                    return;
                }
                Ext.Ajax.request({method: 'DELETE', url: '../api/v1/vente/copie/' + copieId, callback: ouvrirListe});
            }
        });
    },

    goBack: function () {
        const me = this, vente = me.current, btn = me.getVnobtnGoBack && me.getVnobtnGoBack();
        /*
         * cahier du 24/11, point 2, et retours du 25/11 (1.1) : Retour sur une vente en saisie -> fenetre a deux
         * choix : mettre en attente et quitter, ou abandonner la vente (abandon trace, produits retires, l'ecran
         * repart sur une nouvelle saisie). Modification d'une vente cloturee (copie) et prevente : comportement d'avant.
         */
        if (window.PrestigeSaisieVente && btn && vente && vente.lgPREENREGISTREMENTID
                && me.getCategorie() !== 'COPY' && me.getCategorie() !== 'PREVENTE' && !(me.retourApres && me.retourApres.fenetreCmp)) {
            /* retour du 01/12 : ecran vide (produit ajoute puis supprime) -> rien a mettre en attente ni a
             * abandonner : la vente sans produit est retiree sans question et l'ecran est quitte */
            if (me.venteVide()) {
                window.PrestigeSaisieVente.retirerVide(vente.lgPREENREGISTREMENTID);
                me.quitterVente();
                return;
            }
            window.PrestigeSaisieVente.choixRetour(btn, me.actionsSortie(function () {
                me.quitterVente();
            }));
            return;
        }
        me.quitterVente();
    },
    /*
     * Retours du 25/11 : gestes de la fenetre de sortie d'une vente (Retour, changement de menu, rappel d'une autre
     * vente). apresAttente : suite une fois la vente mise en attente. L'abandon laisse toujours l'ecran sur une
     * nouvelle saisie (apresAbandon, facultatif, sinon l'ecran de vente est recharge).
     */
    /*
     * Retours du 25/11 (1.3) : vente en cours = au moins un produit, ou un client a credit (assurance, carnet) choisi.
     * Rend null (on quitte comme avant) ou les gestes de la fenetre ; continuer = la navigation demandee.
     */
    sortieEnCours: function (continuer) {
        const me = this, ecran = Ext.ComponentQuery.query('doventemanager')[0];
        if (!ecran || ecran.isDestroyed || !ecran.isVisible(true) || me.getCategorie() === 'PREVENTE'
                || me.getCategorie() === 'COPY' || (me.retourApres && me.retourApres.fenetreCmp)) {
            return null;
        }
        const id = me.current && me.current.lgPREENREGISTREMENTID;
        const grille = me.getVnogrid && me.getVnogrid();
        const produits = !!id && !!grille && grille.getStore().getCount() > 0;
        const typeVente = me.getTypeVenteCombo && me.getTypeVenteCombo() ? me.getTypeVenteCombo().getValue() : null;
        const credit = !!me.client && (typeVente === '2' || typeVente === '3');
        if (!produits && !credit) {
            /* retour du 01/12 : vente vide laissee par un produit supprime -> retiree sans question */
            if (id && me.venteVide()) {
                window.PrestigeSaisieVente.retirerVide(id);
            }
            return null;
        }
        if (!id) {
            /* client a credit choisi, aucun produit : rien a mettre en attente */
            return {actions: {abandonner: function (ok) {
                ok();
                me.resetAll();
                continuer();
            }}};
        }
        return {actions: me.actionsSortie(function () {
            me.libererRappelVente();
            me.resetAll();
            continuer();
        }, continuer)};
    },
    /* retour du 01/12 : vente ouverte sans produit (grille chargee et vide) ni client a credit ; le serveur
     * revérifie qu'elle n'a aucun produit avant de la retirer */
    venteVide: function () {
        const me = this, id = me.current && me.current.lgPREENREGISTREMENTID;
        const grille = me.getVnogrid && me.getVnogrid();
        const typeVente = me.getTypeVenteCombo && me.getTypeVenteCombo() ? me.getTypeVenteCombo().getValue() : null;
        const credit = !!me.client && (typeVente === '2' || typeVente === '3');
        return !!id && !!grille && !grille.getStore().isLoading() && grille.getStore().getCount() === 0 && !credit
                && !!window.PrestigeSaisieVente && !!window.PrestigeSaisieVente.retirerVide;
    },
    actionsSortie: function (apresAttente, apresAbandon) {
        const me = this, id = me.current && me.current.lgPREENREGISTREMENTID;
        return {
            attente: function (ok, ko) {
                window.PrestigeSaisieVente.attente(id, function () {
                    ok();
                    me.rememberPreventeMode();
                    me.saveModeReglementAttente();
                    apresAttente();
                }, ko);
            },
            abandonner: function (ok, ko) {
                window.PrestigeSaisieVente.supprimer(id, function () {
                    Ext.Ajax.request({
                        method: 'POST',
                        url: '../api/v1/ventestats/remove/' + encodeURIComponent(id),
                        callback: function () {
                            ok();
                            me.libererRappelVente();
                            me.resetAll();
                            if (apresAbandon) {
                                apresAbandon();
                                return;
                            }
                            testextjs.app.getController('App').onRedirectTo('doventemanager', {isEdit: false, record: {}});
                        }
                    });
                }, ko);
            }
        };
    },
    quitterVente: function () {
        const me = this;
        // Sortie d'ecran : la vente rappelee redevient disponible pour les autres caisses
        me.libererRappelVente();
        // Abandon d'une modification de vente clôturée : la copie en attente est supprimée pour ne pas
        // laisser traîner une vente orpheline qu'un autre utilisateur pourrait reprendre et clôturer.
        // (Le bouton ATTENTE reste le moyen de conserver volontairement la copie.)
        if (me.getCategorie() === 'COPY' && me.current && me.current.lgPREENREGISTREMENTID) {
            const copieId = me.current.lgPREENREGISTREMENTID;
            Ext.Ajax.request({
                method: 'DELETE',
                url: '../api/v1/vente/copie/' + copieId,
                callback: function () {
                    me.resetAll();
                    /* demande du 29/10 : retour a « Ventes terminées » avec les criteres de recherche d'avant (et non
                     * aux ventes en attente) */
                    me.versListeApresModification();
                }
            });
            return;
        }
        me.resetAll();
        /* demande du 15/11 : ecran de vente ouvert en fenetre depuis le pointage -> on ferme la fenetre */
        if (me.retourApres && me.retourApres.fenetreCmp) {
            me.versListeApresModification();
            return;
        }
        let xtype = 'cloturerventemanager';
        if (me.getCategorie() === 'PREVENTE') {
            xtype = 'preenregistrementmanager';
        }
        testextjs.app.getController('App').onLoadNewComponentWithDataSource(xtype, "", "", "");
    },
    /* gels du 11/12 : une seule mise en page pour tout le geste (voir enUneMiseEnPage) */
    loadClientAssurance: function (clientData, lgTYPEVENTEID, ayantDroit) {
        return this.enUneMiseEnPage(this.loadClientAssuranceCore, arguments);
    },
    loadClientAssuranceCore: function (clientData, lgTYPEVENTEID, ayantDroit) {
        const me = this;
        /* vente sans client en base : pas de client fantome (champs vides, « undefined ») */
        me.client = clientData ? new testextjs.model.caisse.ClientAssurance(clientData) : null;
        me.getTpContainerForm().removeAll();
        me.showAssureContainer(lgTYPEVENTEID);
        // Le type de vente est passe explicitement : la combo type de vente est repositionnee par un
        // rappel ASYNCHRONE (updateComboxFields) et vaut encore « comptant » a cet instant du
        // rechargement - les blocs carnet (encours/plafond/caution) ne se construisaient jamais.
        me.buildtierspayantContainer(lgTYPEVENTEID);
        me.updateAssurerCmp();
        me.ayantDroit = ayantDroit;
        if (lgTYPEVENTEID === '2') {
            if (ayantDroit) {
                me.getNomAyantDroit().setValue(ayantDroit.strFIRSTNAME);
                me.getPrenomAyantDroit().setValue(ayantDroit.strLASTNAME);
                me.getNumAyantDroit().setValue(ayantDroit.strNUMEROSECURITESOCIAL);
            } else {
                me.updateAyantDroitCmp();
            }
        }

    },
    getTypeReglementToDisplay: function (reglements, differe) {
        /* demande du 28/10 (point 17) : une vente differee se rouvre en « Différé » (avec une part payee en especes a la
         * vente, elle a deux reglements, et les especes passaient avant ; sans reglement enregistre, especes par defaut) */
        /* un differe n'enregistre que la part payee en especes a la vente (0 compris) : c'est la dette qui le signale */
        if (differe || (reglements || []).some((e) => String(e.typeReglement) === '4')) {
            return '4';
        }
        if (reglements && reglements.length > 0) {
            if (reglements.length === 1) {
                return reglements[0].typeReglement;
            } else {
                const hasCach = reglements.find((e) => e.typeReglement === "1");
                if (hasCach) {
                    return '1';
                } else {
                    return reglements[0].typeReglement;
                }
            }
        } else {
            return '1';
        }
    },
    loadVenteData: function (venteId) {
        const me = this;
        Ext.Ajax.request({
            method: 'GET',
            url: '../api/v1/ventestats/' + venteId,
            success: function (response, options) {
                /* gels du 11/12 (moaye, reprise d'une vente) : l'ecran rempli en une seule mise en page */
                me.enUneMiseEnPage(me.appliquerVenteRelue, [response]);
            }
        });

    },
    appliquerVenteRelue: function (response) {
        const me = this;
        const result = Ext.JSON.decode(response.responseText, true);
        if (result.success) {
            let record = result.data;
            let lgTYPEVENTEID = record.lgTYPEVENTEID, lgREMISEID = record.lgREMISEID,
                    lgUSERVENDEURID = record.lgUSERVENDEURID;
            let lgNATUREVENTEID = record.lgNATUREVENTEID, intPRICEREMISE = record.intPRICEREMISE,
                    intPRICE = record.intPRICE,
                    ayantDroit = record.ayantDroit, client = record.client;
            const reglements = record.reglements;
            me.current = {
                'intPRICE': record.intPRICE,
                'lgPREENREGISTREMENTID': record.lgPREENREGISTREMENTID,
                // rappelee en bas de l'ecran, sous la liste des articles
                'dateHeureCreation': record.dateHeureCreation
            };
            /* retour du 25/11, point 4 : la vente rappelee n'est plus « en attente » : le nombre du bouton
             * est relu (sans elle) des qu'elle est ouverte */
            me.majNombreAttente();
            me.netAmountToPay = null;
            me.ayantDroit = ayantDroit;
            /* retours du 10/12 (point 1) : la vente rappelee ne porte que son propre client ; celui de la
             * vente quittee restait en memoire et cachait « ASSOCIER UN CLIENT » sur une vente sans client */
            me.client = null;
            // Vente en attente : pas encore de règlements en base, on
            // restaure le mode mémorisé à la mise en attente : d'abord
            // celui persisté côté serveur, sinon celui du poste (localStorage)
            let typeReglementARestaurer = me.getTypeReglementToDisplay(reglements, record.differe);
            if ((!reglements || reglements.length === 0) && typeReglementARestaurer === '1') {
                typeReglementARestaurer = record.typeReglementAttente
                        || me.getRememberedPreventeMode(record.lgPREENREGISTREMENTID)
                        || typeReglementARestaurer;
            }
            /* photo du 19/12 (et constat du 12/12) : une vente assurance rechargee gardait le titre « VENTE AU COMPTANT » ;
               le titre suit le type de la vente relue, quel qu'il soit (une vente au comptant rappelee juste apres une
               vente assurance ne doit pas garder « VENTE ASSURANCE ») */
            me.resetTitle(lgTYPEVENTEID);
            me.updateComboxFields(lgTYPEVENTEID, lgNATUREVENTEID, lgUSERVENDEURID, typeReglementARestaurer, lgREMISEID);
            me.updateAmountFields((parseInt(intPRICE) - parseInt(intPRICEREMISE)), intPRICEREMISE, intPRICE);
            if (lgTYPEVENTEID === '2' || lgTYPEVENTEID === '3') {
                me.loadClientAssurance(client, lgTYPEVENTEID, ayantDroit);
            }
            if (lgTYPEVENTEID === '1' && client) {
                me.client = new testextjs.model.caisse.ClientLambda(record.client);
                me.updateClientLambdInfos();
                me.showAndHideInfosStandardClient(true);
                // Vente rappelee avec son client : le bouton « associer un client » n'a plus d'objet
                me.refreshBtnClientComptant();
            }
            me.refresh();
            me.afficherPaiementMobile(record.paiementMobile, record.intPRICE - (record.intPRICEREMISE || 0));
            me.controlerDetailPanier(record.lgPREENREGISTREMENTID);


        }
    },
    /**
     * Re-contrôle du panier à son ouverture : entre la mise en attente et la reprise, le stock a pu
     * changer (autre caisse, vente de la boîte). Prévient tout de suite si un produit détail n'est
     * plus couvert par le stock vendable (rayon + boîtes à déconditionner), plutôt que d'attendre le
     * refus à l'encaissement.
     */
    controlerDetailPanier: function (venteId) {
        Ext.Ajax.request({
            method: 'GET',
            headers: {'Content-Type': 'application/json'},
            url: '../api/v1/vente/controle-detail/' + venteId,
            success: function (response) {
                const result = Ext.JSON.decode(response.responseText, true);
                if (result && result.success && result.produits && result.produits.length > 0) {
                    Ext.MessageBox.show({
                        title: 'Stock insuffisant',
                        width: 550,
                        msg: 'Stock insuffisant pour :<br/><b>' + result.produits.join('</b><br/><b>')
                                + '</b><br/>Plus aucune boîte à déconditionner : veuillez modifier les quantités avant de valider la vente.',
                        buttons: Ext.MessageBox.OK,
                        icon: Ext.MessageBox.WARNING
                    });
                }
            }
        });
    },
    /**
     * Demande 62 (point 3b) : prevente deja payee par mobile money a la borne, pas encore cloturee. Le serveur l'a
     * signalee (paiementMobile) et a propose le mode de l'operateur : le bandeau le dit a la caissiere, le mode est
     * verrouille (le montant recu est deja celui du net, en lecture seule, comme pour tout mode mobile). « Terminer la
     * vente » la termine avec ce paiement ; le serveur refuse tout autre mode ou montant (jamais deux encaissements).
     */
    afficherPaiementMobile: function (pm, net) {
        const me = this, contenu = me.getContenu && me.getContenu();
        const vno = contenu && !contenu.destroyed ? contenu.down('ventevno') : null;
        me.paiementMobileVente = pm || null;
        me.majCodesMobile();
        const ancien = vno ? vno.down('#bandeauPaiementMobile') : null;
        if (ancien) {
            vno.remove(ancien, true);
        }
        const mode = me.getVnotypeReglement && me.getVnotypeReglement();
        if (!pm) {
            if (mode && !mode.destroyed && mode.paiementMobileVerrou) {
                mode.paiementMobileVerrou = false;
                mode.setReadOnly(false);
            }
            return;
        }
        if (!vno) {
            return;
        }
        const f = (v) => Ext.util.Format.number(v, '0,000') + ' F';
        const ecart = net !== undefined && net !== null && Number(net) !== Number(pm.montant);
        vno.insert(0, {
            xtype: 'component',
            itemId: 'bandeauPaiementMobile',
            cls: 'vp-paye-mobile' + (ecart ? ' vp-paye-mobile-ecart' : ''),
            margin: '0 0 8 0',
            html: '<b>Déjà payée par ' + Ext.String.htmlEncode(pm.operateurLibelle || 'mobile money') + ' : '
                    + f(pm.montant) + '</b>'
                    + (pm.referenceFournisseur ? ' &middot; n° ' + Ext.String.htmlEncode(pm.referenceFournisseur) : '')
                    + (pm.payeLe ? ' &middot; ' + Ext.String.htmlEncode(String(pm.payeLe).substring(0, 16)) : '')
                    + '<br/>' + (ecart
                            ? 'Le net de la vente (' + f(net) + ') a changé depuis le paiement : le mode '
                            + Ext.String.htmlEncode(pm.operateurLibelle || '') + ' doit porter ' + f(pm.montant)
                            + ', le reste dans un autre mode.'
                            : 'Ne rien encaisser : « Terminer la vente » la termine avec ce paiement.')
        });
        if (mode && !mode.destroyed) {
            mode.paiementMobileVerrou = true;
            mode.setReadOnly(true);
        }
    },
    loadExistantSale: function (venteId) {
        const me = this, contenu = me.getContenu();
        contenu.removeAll();
        const vno = Ext.create('testextjs.view.vente.VenteVNO');
        contenu.add(vno);
        me.loadVenteData(venteId);
        /* plan du 09/11, point 11 : sur l'ecran de prevente (scan du QR ou du numero compris), la vente rechargee garde
         * la vue de prevente (ni encaissement ni cloture, « Fermer la prevente ») ; ce n'est pas une prise en caisse */
        if (me.getCategorie() === 'PREVENTE') {
            me.componentsToHidePresales();
            me.getVnobtnCloture().hide();
            me.getBtnClosePrevente().show();
            return;
        }
        /* plan du 08/11, point 15.3 : prise en caisse d'une prevente (le serveur ne retient que la premiere ouverture
         * d'une prevente d'un autre vendeur) ; sans effet sur la vente, une erreur est ignoree */
        if (venteId) {
            Ext.Ajax.request({method: 'POST', url: '../api/v1/vente/prise-en-caisse/' + encodeURIComponent(venteId), failure: Ext.emptyFn});
        }
    },
    /**
     * Nomme le bloc et le montant selon le type de vente : « assurance » en vente assurance, « carnet » en
     * vente carnet. « Tiers payant » est le terme du modele de donnees, pas celui de la caissiere, et il
     * designait la meme chose dans les deux cas.
     *
     * Appele depuis resetTitle (changement de type par la combo) et depuis showAssureContainer (rappel
     * d'une vente existante, ou la combo est repositionnee sans evenement select).
     */
    /**
     * Entree sur un numero de bon : on passe au numero de bon de l'assurance SUIVANTE s'il y en a une,
     * sinon au champ de selection du produit. Une vente peut porter deux ou trois assurances ; il fallait
     * jusqu'ici viser chaque champ a la souris.
     *
     * Les champs sont pris dans leur ordre d'AFFICHAGE, et non par le numero d'ordre porte par leur itemId :
     * ce numero vient du serveur et peut sauter une valeur quand une assurance a ete retiree de la vente.
     */
    bonSuivantOuProduit: function (champCourant) {
        const me = this;
        const formulaire = me.getTpContainerForm && me.getTpContainerForm();
        const bons = formulaire ? formulaire.query('textfield').filter(function (c) {
            return c.itemId && c.itemId.indexOf('refBon') === 0;
        }) : [];
        const position = bons.indexOf(champCourant);
        if (position !== -1 && position + 1 < bons.length) {
            bons[position + 1].focus(false, 100);
            return;
        }
        const produit = me.getVnoproduitCombo && me.getVnoproduitCombo();
        if (produit) {
            produit.focus(true, 100);
        }
    },
    appliquerLibellesTiersPayant: function (typeVente) {
        const me = this;
        const carnet = (typeVente === '3');
        const bloc = me.getTpContainer && me.getTpContainer();
        if (bloc && bloc.setTitle) {
            bloc.setTitle('<span style="color:blue;">'
                    + (carnet ? 'INFOS COMPTE CARNET' : 'INFOS ASSURANCE') + '</span>');
        }
        const montant = me.getMontantTp && me.getMontantTp();
        if (montant && montant.setFieldLabel) {
            montant.setFieldLabel(carnet ? 'PART CARNET:' : 'PART ASSURANCE:');
        }
        // En vente carnet, la carte du client ne concerne pas un assure : elle prend le nom du metier.
        const carteClient = me.getAssureCmp && me.getAssureCmp();
        if (carteClient && carteClient.setTitle) {
            carteClient.setTitle('<span style="color:blue;">'
                    + (carnet ? 'INFOS CLIENT CARNET' : 'INFOS ASSURE') + '</span>');
        }
    },
    resetTitle: function (typeVente) {
        const me = this;
        if (typeVente) {
            if (typeVente === '1') {
                me.getDoventemanager().setTitle('VENTE AU COMPTANT');
            } else if (typeVente === '2') {
                me.getDoventemanager().setTitle('VENTE ASSURANCE');
            } else if (typeVente === '3') {
                me.getDoventemanager().setTitle('VENTE CARNET');
            }
        } else {
            me.getDoventemanager().setTitle('VENTE AU COMPTANT');

        }
        me.appliquerLibellesTiersPayant(typeVente);

    },
    /* Apres une modification (abandonnee, refusee, sans changement) : l'ecran qui l'a lancee (demande du 15/11 :
     * pointage des bons), sinon « Ventes terminées » avec les criteres d'avant. */
    versListeApresModification: function () {
        const r = this.retourApres;
        this.retourApres = null;
        /* demande du 15/11 : modification en fenetre au-dessus du pointage : la fenetre se ferme, le pointage reste */
        if (r && r.fenetreCmp) {
            if (!r.fenetreCmp.destroyed && !r.fenetreCmp.isDestroyed) {
                r.fenetreCmp.fermeParCode = true;
                r.fenetreCmp.close();
            }
            return;
        }
        if (r && r.xtype) {
            testextjs.app.getController('App').onRedirectTo(r.xtype, r.data || {});
            return;
        }
        testextjs.app.getController('App').onRedirectTo('ventemanager', {retourModification: true});
    },
    /* Cloture reussie d'une vente modifiee depuis le pointage : retour au pointage (sinon, comme avant, nouvelle vente) */
    retourApresCloture: function () {
        if (this.retourApres) {
            this.versListeApresModification();
        }
    },
    chargerCopieDeVenteAmodifier: function (venteId) {
        const me = this;
        Ext.Ajax.request({
            method: 'PUT',
            url: '../api/v1/vente/modifier-vente-terme/' + venteId,
            success: function (response, options) {
                const result = Ext.JSON.decode(response.responseText, true);
                if (result.success) {
                    const record = result.data;
                    me.loadExistantSale(record.lgPREENREGISTREMENTID);
                } else {
                    /* demande du 28/10 (point 18) : modification refusee (differe deja regle...) : on le dit et on
                     * revient a « Ventes terminées » avec les criteres de recherche d'avant */
                    Ext.MessageBox.show({title: 'Modification impossible', width: 440,
                        msg: (result && result.msg) || 'La vente ne peut pas être modifiée.',
                        buttons: Ext.MessageBox.OK, icon: Ext.MessageBox.WARNING,
                        fn: function () {
                            me.resetAll();
                            me.versListeApresModification();
                        }});
                }

            }
        });

    },

    goToVenteView: function () {
        const me = this, view = me.getDoventemanager(), contenu = me.getContenu();
        const data = view.getData();
        /* demande du 15/11 : modification lancee depuis le pointage des bons -> retour au pointage ensuite */
        me.retourApres = data && data.isEdit && data.categorie === 'COPY' && data.retour ? data.retour : null;
        if (data) {
            const isEdit = data.isEdit;
            me.categorie = data.categorie;
            if (isEdit && me.getCategorie() === 'VENTE') {
                const record = data.record;
                me.loadExistantSale(record.lgPREENREGISTREMENTID);
            } else if (me.getCategorie() === 'PREVENTE' && !isEdit) {
                me.current = null;
                me.netAmountToPay = null;
                me.client = null;
                contenu.removeAll();
                const vno = Ext.create('testextjs.view.vente.VenteVNO');
                contenu.add(vno);
                me.componentsToHidePresales();
                me.updateComboxFields(null, null, null, null, null);
                me.getVnobtnCloture().hide();
                if (me.getCategorie() === 'PREVENTE') {
                    me.getBtnClosePrevente().show();
                }
            } else if (isEdit && me.getCategorie() === 'PREVENTE') {
                const record = data.record;
                me.loadExistantSale(record.lgPREENREGISTREMENTID);
                me.componentsToHidePresales();
                me.getVnobtnCloture().hide();
                if (me.getCategorie() === 'PREVENTE') {
                    me.getBtnClosePrevente().show();
                }


            } else if (isEdit && me.getCategorie() === 'COPY') {
                const record = data.record;
                me.chargerCopieDeVenteAmodifier(record.lgPREENREGISTREMENTID);


            } else {
                me.current = null;
                me.netAmountToPay = null;
                me.client = null;
                contenu.removeAll();
                const vno = Ext.create('testextjs.view.vente.VenteVNO');
                contenu.add(vno);
                me.updateComboxFields(null, null, null, null, null);
            }
        } else {
            me.current = null;
            me.netAmountToPay = null;
            me.client = null;
            contenu.removeAll();
            const vno = Ext.create('testextjs.view.vente.VenteVNO');
            contenu.add(vno);
            me.updateComboxFields(null, null, null, null, null);
        }
    },
    componentsToHidePresales: function () {
        const me = this, typeRegle = me.getVnotypeReglement(), encaissement = me.getEncaissement();
        typeRegle.hide();
        encaissement.hide();

    },

    checkSansBon: function () {
        let me = this;
        Ext.Ajax.request({
            method: 'GET',
            url: '../api/v1/common/vente-sansbon',
            success: function (response, options) {
                const result = Ext.JSON.decode(response.responseText, true);
                if (result.success) {
                    me.venteSansBon = result.data;
                }
            }

        });
    },
    checkModificationPrixU: function () {
        let me = this;
        Ext.Ajax.request({
            method: 'GET',
            url: '../api/v1/common/autorisation-prix-vente',
            success: function (response, options) {
                const result = Ext.JSON.decode(response.responseText, true);
                if (result.success) {
                    me.canModifyPu = result.data;
                }
            }

        });
    },
    checkShowStock: function () {
        let me = this;
        Ext.Ajax.request({
            method: 'GET',
            url: '../api/v1/common/autorisations/showstock',
            success: function (response, options) {
                const result = Ext.JSON.decode(response.responseText, true);
                if (result.success) {
                    me.showStock = result.data;
                }
            }

        });
    },

    onPrintTicketCopy: function (id) {
        let url = '../api/v1/vente/copy/' + id;
        const progress = Ext.MessageBox.wait('Veuillez patienter . . .', 'En cours de traitement!');
        Ext.Ajax.request({
            headers: {'Content-Type': 'application/json'},
            method: 'POST',
            url: url,
            success: function (response, options) {
                progress.hide();

            },
            failure: function (response, options) {
                progress.hide();
            }

        });
    },
    /* demande du 15/11 : la vente modifiee en fenetre depuis le pointage peut etre fermee avant le retour de
       l'impression : plus de champ produit, rien a focaliser */
    focusProduitSiPresent: function () {
        const combo = this.getVnoproduitCombo();
        if (combo && !combo.destroyed && !combo.isDestroyed) {
            combo.focus(true, 100);
        }
    },
    onPrintTicket: function (params, typeVenteCombo) {
        const me = this;
        let url = (typeVenteCombo === '1' ? '../api/v1/vente/ticket/vno' : '../api/v1/vente/ticket/vo');
        Ext.Ajax.request({
            headers: {'Content-Type': 'application/json'},
            method: 'POST',
            url: url,
            params: Ext.JSON.encode(params),
            success: function (response, options) {
                // Ticket refusé par le serveur (vente incomplète) : le dire, au lieu de laisser la
                // caissière attendre un ticket qui ne sortira pas.
                const result = Ext.JSON.decode(response.responseText, true);
                if (result && result.success === false && result.venteIncomplete && result.msg) {
                    Ext.MessageBox.show({
                        title: 'Vente incomplète',
                        width: 560,
                        msg: result.msg,
                        buttons: Ext.MessageBox.OK,
                        icon: Ext.MessageBox.ERROR
                    });
                }
                me.focusProduitSiPresent();
            },
            failure: function (response, options) {
                me.focusProduitSiPresent();
            }

        });
    },
    /*
     * Remise a zero de l'ecran (cloture, mise en attente, sortie). Demande du 11/12 (sonde et profil Firefox de moaye) :
     * chaque champ remis a zero, chaque bloc cache relancait une mise en page de tout l'ecran (21 au comptant, 40 apres
     * une vente assurance, jusqu'a 1 s sur la caisse). Les mises en page sont suspendues pendant la remise a zero et
     * faites une seule fois a la fin ; la hauteur de la grille (fitGridToPanel, qui mesure l'ecran) est calculee
     * ensuite, sur l'ecran deja remis.
     */
    resetAll: function (montantRemis) {
        const me = this;
        me._remiseAZeroEnCours = true;
        Ext.suspendLayouts();
        try {
            me.remettreEcranAZero(montantRemis);
        } finally {
            me._remiseAZeroEnCours = false;
            Ext.resumeLayouts(true);
        }
        if (me._gridFillMode) {
            const grid = me.getVnogrid && me.getVnogrid();
            if (grid) {
                if (Ext.AbstractComponent.layoutSuspendCount) {
                    // un appelant tient encore les mises en page : mesurer une fois l'ecran pose
                    Ext.defer(me.fitGridToPanel, 1, me, [grid]);
                } else {
                    me.fitGridToPanel(grid);
                }
            }
        }
    },
    remettreEcranAZero: function (montantRemis) {
        const me = this;
        me._montantRecuCle = null; // gels du 11/12 : la prochaine saisie du montant recu est toujours calculee
        me.afficherPaiementMobile(null);
        me.current = null;
        me._pendingModeNeedsClient = false;
        me._appliedTypeReglement = '1';
        me.resetExtraModeCmp();
        me.fermerTicketMonnaie();
        if (me.tmCmp('ticketMonnaieVolet')) {
            me.tmCmp('ticketMonnaieVolet').hide();
        }
        me.ticketMonnaieDue = 0;
        if (montantRemis !== undefined) {
            me.getDernierMonnaie().setValue(montantRemis);
        }
        me.getMontantRecu().enable();
        me.getMontantRecu().setReadOnly(false);
        me.viderGrilleVente();
        me.verifierInteractions(null);
        me.netAmountToPay = null;

        me.client = null;
        me.ayantDroit = null;
        me.ancienTierspayant = null;
        me.getMontantNet().setValue(0);
        me.getMonnaie().setValue(0);
        me.getVnomontantRemise().setValue(0);
        me.getTotalField().setValue(0);
        me.getMontantRecu().setValue(0);
        me.getUserCombo().clearValue();
        me.getUserCombo().setValue(null);
        /* retours du 13/10 (point 11) : le conseil ne passe pas d'une vente a la suivante */
        var conseil = Ext.ComponentQuery.query('doventemanager #conseil')[0];
        if (conseil) {
            conseil.clearValue();
        }
        me.getVnobtnCloture().enable();
        if (me.getInfosClientStandard().isVisible()) {
            me.resetClientLambdaInfos();
        }
        if (me.getCbContainer().isVisible()) {
            me.resetCbCompoent();
        }
        me.getTpContainerForm().removeAll();
        me.hideAssureContainer();
        me.updateComboxFields(null, null, null, null, null);
        me.resetTitle(null);
        me.toRecalculate = true;

    },
    /*
     * Grille de la vente suivante. « actuel » : rechargement de la page 1 sans vente (voile compris), comme avant ;
     * « simple » : meme appel, sans voile ; « mieux » : la grille est videe sur place, sans appel.
     */
    viderGrilleVente: function () {
        const me = this, grid = me.getVnogrid(), store = grid.getStore(), mode = me.modeEffet();
        if (mode === 'mieux') {
            store.currentPage = 1;
            store.loadRawData({data: [], total: 0});
            store.fireEvent('load', store, [], true);
            return;
        }
        const voile = mode === 'simple' ? grid.getView().loadMask : null;
        const voileCoupe = voile && Ext.isObject(voile) && !voile.disabled;
        if (voileCoupe) {
            voile.disabled = true;
        }
        store.loadPage(1, {
            params: {
                venteId: null,
                query: null,
                statut: null
            },
            callback: function () {
                if (voileCoupe) {
                    voile.disabled = false;
                }
            }
        });
    },
    resetClientLambdaInfos: function () {
        const me = this;
        me.client = null;
        me.getNomClient().setValue('');
        me.getPrenomClient().setValue('');
        me.getTelephoneClient().setValue('');
        me.getCommentaire().setValue('');
        me.getInfosClientStandard().hide();
        me.toRecalculate = true;
    },
    resetCbCompoent: function () {
        const me = this;
        me.getRefCb().setValue('');
        me.getBanque().setValue('');
        me.getLieuxBanque().setValue('');
        me.getCbContainer().hide();
        me.toRecalculate = true;
    },
    restetRemiseCmb: function (lgREMISEID) {
        const me = this;
        if (lgREMISEID) {
            const remiseCombo = me.getVnoremise();
            remiseCombo.getStore().load(function (records, operation, success) {
                remiseCombo.setValue(lgREMISEID);
            });

        } else {
            me.getVnoremise().clearValue();
            me.getVnoremise().setValue(null);
        }
    },
    /*
     * Retours du 10/10 (video bugVente) : sur une vente deja creee, la recherche envoyait « detacher le client » puis,
     * sans attendre, « rattacher le client trouve » : les deux s'executaient en meme temps et, une fois sur deux, la
     * vente restait SANS client en base alors que l'ecran l'affichait (« Cette vente n'a plus de client », puis
     * « TPundefined / undefined% » au rappel). Le client en place n'est plus detache : il reste sur la vente et a
     * l'ecran jusqu'a ce qu'un autre soit choisi ; le rattachement remplace alors client et tiers payant d'un coup.
     */
    onClientSearchTextField: function (field, e, options) {
        if (e.getKey() === e.ENTER) {
            const me = this;
            if (field.getValue() && field.getValue().trim() !== '') {
                if (!me.getCurrent()) {
                    me.client = null;
                    me.restetRemiseCmb(null);
                    me.updateAssurerResetCmp();
                    me.updateAyantDroitResetCmp();
                    me.getTpContainerForm().removeAll();
                }
                me.loadAssuranceClient(field.getValue());
            }
            field.setValue('');
        }
    },
    /**
     * Caisse fermee au moment de valider : plutot que d'annoncer l'impasse et de laisser l'operateur
     * quitter la vente pour aller au menu, on propose de l'ouvrir sur place. La reponse "oui" ouvre
     * l'ecran d'ouverture de caisse en fenetre modale, exactement comme si on s'y etait rendu.
     *
     * Meme motif que DoReglement.afficherErreurReglement, qui traitait deja ce cas cote reglement de
     * facture : un seul comportement pour une meme situation.
     */
    /*
     * Finalisation d'une vente, la caisse etant ouverte. Extrait tel quel du gestionnaire du bouton
     * « Terminer la vente » pour pouvoir etre rejoue apres une ouverture de caisse faite depuis la vente.
     */
    finaliserVenteCaisseOuverte: function (typeVenteCombo, typeRegle) {
        const me = this;
        if (typeVenteCombo === '1') {
            if (typeRegle === '1') {
                me.onbtncloturerVnoComptant(typeRegle);
            } else {
                let client = me.getClient();
                if (client) {
                    me.onbtncloturerVnoComptant(typeRegle);
                } else {
                    Ext.MessageBox.show({
                        title: 'Message d\'erreur',
                        width: 550,
                        msg: 'Veuillez ajouter un client à la vente',
                        buttons: Ext.MessageBox.OK,
                        icon: Ext.MessageBox.ERROR,
                        fn: function (buttonId) {
                            if (buttonId === "ok") {
                                me.showAndHideInfosStandardClient(true);
                            }
                        }
                    });
                }
            }
        } else {
            me.onbtncloturerAssurance(typeRegle);
        }
    },

    proposerOuvertureCaisse: function (suite) {
        const me = this;
        Ext.Msg.confirm('Caisse fermée', 'Votre caisse est fermée, voulez-vous l\'ouvrir ?', function (btn) {
            if (btn !== 'yes') {
                return;
            }
            Ext.create('Ext.window.Window', {
                title: 'Ouverture de caisse',
                /* Dessin du theme (05/10) : seule la presentation change. */
                cls: 'ouv-caisse',
                /* Le curseur dans le montant : la fenetre prenait le focus apres le champ, il fallait cliquer. */
                defaultFocus: '#coffreCaisseAmount',
                modal: true,
                width: 470,
                autoScroll: true,
                layout: 'fit',
                items: [{xtype: 'ouverturecaissemanger'}],
                listeners: {
                    /*
                     * La fenetre refermee, la caisse vient peut-etre d'etre ouverte : on relit son
                     * etat avant de reprendre. Sans cela l'ecran de vente gardait « caisse fermee »
                     * en memoire et reposait la meme question a chaque clic sur « Terminer la vente ».
                     */
                    close: function () {
                        me.cheickCaisse(suite);
                    }
                }
            }).show();
        });
    },

    onQueryClientAssurance: function (field, e, options) {
        if (e.getKey() === e.ENTER) {
            this.rechercherClientAssurance(field);
        }
    },

    /**
     * Recherche automatique des 2 caracteres saisis. Le seuil evite d'interroger le serveur sur une
     * seule lettre, qui ramenerait presque tout le fichier client ; le buffer declare a l'ecoute de
     * l'evenement laisse finir la frappe, pour n'envoyer qu'une requete.
     *
     * En dessous de 2 caracteres on ne fait rien : la grille garde le dernier resultat plutot que de
     * se vider sous les yeux de la caissiere pendant qu'elle corrige sa saisie.
     */
    onQueryClientAssuranceKeyUp: function (field, e) {
        if (e.getKey() === e.ENTER) {
            // Deja traite par specialkey : ne pas lancer deux fois la meme recherche.
            return;
        }
        if ((field.getValue() || '').trim().length < 2) {
            return;
        }
        this.rechercherClientAssurance(field);
    },

    /** Chemin unique de recherche : bouton, touche Entree et saisie automatique passent tous par ici. */
    rechercherClientAssurance: function (field) {
        const me = this, grid = me.getGridClientAss();
        let typeVenteId = me.getTypeVenteCombo().getValue();
        let typeClientId = '';
        if (typeVenteId === '2') {
            typeClientId = '1';
        } else if (typeVenteId === '3') {
            typeClientId = '2';
        }
        if (field.getValue() && field.getValue().trim() !== '') {
            grid.getStore().load({
                params: {
                    'query': field.getValue(),
                    'typeClientId': typeClientId
                }
            });
        }
    },
    loadAssuranceClient: function (queryString) {
        const me = this;
        const typeVenteId = me.getTypeVenteCombo().getValue();
        if (typeVenteId === "1") {
            return false;
        }
        const progress = me.attenteEcran([me.getClientSearchTextField()]);
        let clientStore = Ext.create('testextjs.store.caisse.RechercheClientAss');
        let typeClientId = '';
        if (typeVenteId === '2') {
            typeClientId = '1';
        } else if (typeVenteId === '3') {
            typeClientId = '2';
        }
        clientStore.load(
                {
                    params: {
                        'query': queryString,
                        'typeClientId': typeClientId
                    },
                    callback: function (records, operation, successful) {
                        progress.hide();
                        if (successful) {
                            if (records.length > 1) {
                                Ext.create('testextjs.view.vente.user.ClientGrid', {data: clientStore}).show();
                            } else if (records.length === 1) {
                                me.choisirClientAssurance(records[0]);
                            } else {
                                Ext.MessageBox.show({
                                    title: 'INFOS',
                                    msg: 'Voulez-vous ajouter un nouveau client ?',
                                    buttons: Ext.MessageBox.YESNO,
                                    fn: function (button) {
                                        if ('yes' == button) {
                                            me.onbtnClientAssurence();
                                        }
                                    },
                                    icon: Ext.MessageBox.QUESTION
                                });
                            }

                        } else {
                            /* plan « clients assures » (02/11), etape 5 : une erreur de lecture est dite, plus tue */
                            me.onBtnCancelClient();
                            Ext.MessageBox.alert('Recherche du client', 'La recherche du client a échoué : réessayez. Si l’erreur revient, le support en a la trace.');
                        }
                    }
                });


    },
    /** Journal d'appaul du 21/11 (N2) : apres une recherche du client en echec, la fenetre de choix n'est pas ouverte ;
     * la detruire levait une erreur qui empechait le message « La recherche du client a échoué ». */
    onBtnCancelClient: function () {
        const me = this, fenetre = me.getAssuranceClient(), champ = me.getClientSearchTextField();
        if (fenetre) {
            fenetre.destroy();
        }
        if (champ) {
            champ.setValue('');
        }
    },
    onGridRowSelect: function (g, record) {
        const me = this;
        me.choisirClientAssurance(record[0]);
        me.onBtnCancelClient();
    },
    updateCurrentVenteClientData: function (client, tierspayant) {
        const me = this;
        const current = me.getCurrent();
        let ayantDroitId = null;

        const ayantDroits = client.get('ayantDroits');
        Ext.each(ayantDroits, function (item) {
            if (client.get('strNUMEROSECURITESOCIAL') === item.strNUMEROSECURITESOCIAL) {
                ayantDroitId = item.lgAYANTSDROITSID;
            }

        });

        const datas = {
            tierspayants: [tierspayant],
            clientId: client.get('lgCLIENTID'),
            ayantDroitId: ayantDroitId
        };
        const venteId = current.lgPREENREGISTREMENTID;
        me.rattachementClient = (me.rattachementClient || 0) + 1;
        const fin = function (o) {
            me.rattachementClient = Math.max(0, (me.rattachementClient || 1) - 1);
            const attente = me.apresRattachementClient || [];
            me.apresRattachementClient = [];
            if (!o || !o.success) {
                /* rien n'a change en base : l'ecran reprend l'etat reel de la vente */
                Ext.MessageBox.show({
                    title: 'Client de la vente', width: 520, icon: Ext.MessageBox.WARNING, buttons: Ext.MessageBox.OK,
                    msg: Ext.String.htmlEncode((o && o.msg) || 'Le client n\'a pas pu être rattaché à la vente (serveur injoignable).')
                            + '<br>L\'écran reprend la vente telle qu\'elle est enregistrée.'
                });
                me.loadVenteData(venteId);
                return;
            }
            me.verifierContreIndications(venteId, false, datas.clientId); // le dossier du client rattache (05/12)
            if (!me.rattachementClient) {
                attente.forEach(function (f) {
                    f();
                });
            }
        };
        Ext.Ajax.request({
            method: 'PUT',
            headers: {'Content-Type': 'application/json'},
            url: '../api/v1/vente/client/' + venteId,
            params: Ext.JSON.encode(datas),
            success: function (response) {
                fin(Ext.JSON.decode(response.responseText, true));
            },
            failure: function () {
                fin(null);
            }
        });
    },

    /** Le net a payer attend la fin d'un rattachement de client en cours (sinon il partirait sur l'ancien etat). */
    quandClientRattache: function (f) {
        const me = this;
        if (me.rattachementClient) {
            me.apresRattachementClient = (me.apresRattachementClient || []).concat([f]);
            return true;
        }
        return false;
    },

    /**
     * Rapport du centre de support (J5) : un client assure sans tiers-payant faisait lever « numBon of undefined »
     * (addTpCmp recevait tierspayants[0], absent) et la vente restait sans bloc tiers-payant ni message. Il n'est plus
     * pris : la caissiere est prevenue, le client deja en place reste.
     */
    /* gels du 11/12 : une seule mise en page pour tout le geste (voir enUneMiseEnPage) */
    choisirClientAssurance: function (client) {
        return this.enUneMiseEnPage(this.choisirClientAssuranceCore, arguments);
    },
    choisirClientAssuranceCore: function (client) {
        const me = this;
        /* journaux de capitale du 24/12 : reponse arrivee apres la sortie de l'ecran de vente, « getTypeVenteCombo() is
           undefined ». Il n'y a plus de vente a completer : le client n'est pas pris, la fenetre de choix se ferme. */
        if (!me.getTypeVenteCombo()) {
            return;
        }
        if (client && !me.aDesTiersPayants(client)) {
            me.signalerClientSansTiersPayant(client);
            return;
        }
        me.client = client;
        me.onSelectClientAssurance();
    },
    aDesTiersPayants: function (client) {
        const tierspayants = client ? client.get('tiersPayants') : null;
        return Ext.isArray(tierspayants) && tierspayants.length > 0 && !!tierspayants[0];
    },
    signalerClientSansTiersPayant: function (client) {
        const nom = client ? Ext.String.trim((client.get('strFIRSTNAME') || '') + ' ' + (client.get('strLASTNAME') || '')) : '';
        Ext.MessageBox.show({
            title: 'Client sans tiers-payant',
            msg: 'Le client ' + Ext.String.htmlEncode(nom) + ' n’a aucun tiers-payant. Associez-lui un tiers-payant sur sa fiche'
                    + ' avant de l’utiliser pour une vente assurance.',
            buttons: Ext.MessageBox.OK,
            icon: Ext.MessageBox.WARNING
        });
    },
    /* gels du 11/12 : une seule mise en page pour tout le geste (voir enUneMiseEnPage) */
    onSelectClientAssurance: function () {
        return this.enUneMiseEnPage(this.onSelectClientAssuranceCore, arguments);
    },
    onSelectClientAssuranceCore: function () {
        const me = this;
        const typeVenteId = me.getTypeVenteCombo().getValue();
        const client = me.getClient();
        if (client) {
            const tierspayants = client.get('tiersPayants');
            if (me.getCurrent()) {
                me.updateCurrentVenteClientData(client, tierspayants[0]);
            }
            me.updateAssurerResetCmp();
            me.updateAyantDroitResetCmp();
            me.updateAssurerCmp();
            if (typeVenteId === '2') {
                me.restetRemiseCmb(null);
                me.updateAyantDroitCmp();
                me.addTpCmp(tierspayants[0]);
                me.buildBtnAddTierspayant();
            } else {
                me.addTpCmp(tierspayants[0]);
                me.restetRemiseCmb(client.get('remiseId'));
            }

        }
    },

    onNewClientAssurance: function () {
        const me = this;
        let client = me.getClient();
        if (client) {
            const tierspayants = client.get('tiersPayants');
            if (!me.aDesTiersPayants(client)) {
                me.signalerClientSansTiersPayant(client);
                return;
            }
            me.updateAssurerCmp();
            me.updateAyantDroitCmp();
            me.addTpCmp(tierspayants[0]);
            me.buildBtnAddTierspayant();
        }

    },
    onClientAssuranceUpdate: function () {
        const me = this;
        const client = me.getClient();
        if (client) {
            const tierspayants = client.get('tiersPayants');
            if (!me.aDesTiersPayants(client)) {
                me.signalerClientSansTiersPayant(client);
                return;
            }
            me.updateAssurerCmp();
            me.addTpCmp(tierspayants[0]);
        }

    },
    updateAssurerCmp: function () {
        const me = this;
        const client = me.getClient();
        if (client) {
            me.getNomAssure().setValue(client.get('strFIRSTNAME'));
            me.getPrenomAssure().setValue(client.get('strLASTNAME'));
            me.getNumAssure().setValue(client.get('strNUMEROSECURITESOCIAL'));
        }
    },
    updateAssurerResetCmp: function () {
        const me = this;
        me.getNomAssure().setValue('');
        me.getPrenomAssure().setValue('');
        me.getNumAssure().setValue('');
    },
    updateAyantDroitResetCmp: function () {
        const me = this;
        me.ayantDroit = null;
        me.getNomAyantDroit().setValue('');
        me.getPrenomAyantDroit().setValue('');
        me.getNumAyantDroit().setValue('');
    },
    updateAyantDroitCmp: function () {
        const me = this;
        const client = me.getClient();
        if (client) {
            let ayantDroits = client.get('ayantDroits'), ayantDroit = null;
            if (ayantDroits.length === 1) {
                ayantDroit = ayantDroits[0];
            } else {
                Ext.each(ayantDroits, function (item) {
                    if ((client.get('strNUMEROSECURITESOCIAL') === item.strNUMEROSECURITESOCIAL) || (client.get('strCODEINTERNE') === item.strCODEINTERNE)
                            || (client.get('fullName') === item.fullName)) {
                        ayantDroit = item;
                        return;
                    }
                });
            }
            me.ayantDroit = ayantDroit;
            if (ayantDroit) {
                me.getNomAyantDroit().setValue(ayantDroit.strFIRSTNAME);
                me.getPrenomAyantDroit().setValue(ayantDroit.strLASTNAME);
                me.getNumAyantDroit().setValue(ayantDroit.strNUMEROSECURITESOCIAL);
            }

        }
    },
    onBtnClientAssuranceClick: function (grid, rowIndex, colIndex) {
        const me = this;
        const record = grid.getStore().getAt(colIndex);
        me.choisirClientAssurance(record);
        me.onBtnCancelClient();
    },
    addTpCmp: function (record) {
        let me = this, tpContainerForm = me.getTpContainerForm();
        if (!record) {
            return; // J5 : aucun tiers-payant a afficher
        }
        // Ne pas perdre le numero de bon deja saisi : la reconstruction du bloc (apres
        // enregistrement de la fiche client par exemple) repart du record serveur, qui ne
        // connait pas encore ce bon - il vidait la saisie de la caissiere.
        if (!record.numBon) {
            const bonExistant = me.champDuBlocTp(tpContainerForm, 'textfield', 'refBon');
            if (bonExistant && bonExistant.getValue()) {
                record.numBon = bonExistant.getValue();
            }
        }
        tpContainerForm.removeAll();
        let cmp = me.buildCmp(record);
        tpContainerForm.add(cmp);
    },

    onbtnModifierInfo: function (btn) {
        const me = this;
        let      typeVenteCombo = me.getTypeVenteCombo().getValue();
        let client = me.getClient();

        if (!client) {
            return;
        }
        // Le record retenu vient de la recherche precedente : entre-temps le client a pu changer
        // (propagation d'un plafond depuis la fiche du tiers payant, modification sur un autre
        // poste). On recharge depuis la base avant d'alimenter le formulaire ; si la lecture
        // echoue, on garde le record en memoire plutot que d'empecher la modification.
        /* verrou du double clic (15/10) : une seule fenetre tant que le serveur n'a pas repondu */
        /* client sans identifiant (pas encore enregistre) : rien a relire, la fiche s'ouvre sur le record (sans appel
           « client-assurance//0 », refuse par le serveur) */
        if (!client.get('lgCLIENTID')) {
            me.ouvrirModificationClient(typeVenteCombo, client);
            return;
        }
        const fin = window.PrestigeChargement ? PrestigeChargement.verrou('modifier-client', btn && btn.up ? btn.up('panel') : null, 'Ouverture de la fiche du client') : Ext.emptyFn;
        if (!fin) {
            return;
        }
        Ext.Ajax.request({
            method: 'GET',
            url: '../api/v1/client/client-assurance/' + encodeURIComponent(client.get('lgCLIENTID')) + '/0',
            callback: fin,
            success: function (response) {
                const result = Ext.JSON.decode(response.responseText, true);
                if (result && result.success && result.data) {
                    client = new testextjs.model.caisse.ClientAssurance(result.data);
                    me.client = client;
                }
                me.ouvrirModificationClient(typeVenteCombo, client);
            },
            failure: function () {
                me.ouvrirModificationClient(typeVenteCombo, client);
            }
        });
    },

    ouvrirModificationClient: function (typeVenteCombo, client) {
        const me = this;
        me.ancienTierspayant = client.get('lgTIERSPAYANTID');
        let clientwin;
        if (typeVenteCombo === '2') {
            clientwin = Ext.create('testextjs.view.vente.user.addClientAssurance');
            me.getTpComplementaireGrid().getStore().load({
                params: {"clientId": client.get('lgCLIENTID')}
            });
            me.getClientAssuranceForm().loadRecord(client);
            clientwin.show();
            me.getNomAssClient().focus(false, 50);
        } else if (typeVenteCombo === '3') {
            clientwin = Ext.create('testextjs.view.vente.user.AddCarnet');
            me.getClientCarnetForm().loadRecord(client);
            clientwin.show();
            me.getNomCarnetClient().focus(false, 100);
        }
    },
    onbtnClientAssurence: function () {
        let clientwin;
        let me = this,
                typeVenteCombo = me.getTypeVenteCombo().getValue();
        /* video du 13/11 : une CREATION, jamais la modification d'un client ouvert auparavant (sinon le client cree
           n'etait pas rattache a la vente : « Client absent de cette vente ») */
        me.ancienTierspayant = null;
        if (typeVenteCombo === '2') {
            clientwin = Ext.create('testextjs.view.vente.user.addClientAssurance');
            clientwin.show();
            me.getNomAssClient().focus(false, 100);
        } else if (typeVenteCombo === '3') {
            clientwin = Ext.create('testextjs.view.vente.user.AddCarnet');
            clientwin.show();
            me.getNomCarnetClient().focus(false, 50);
        }
    },
    onBtnCancelAssClient: function () {
        const me = this, addaddclientwindow = me.getAddaddclientwindow();
        addaddclientwindow.destroy();
    },
    onBtnCancelCarnet: function () {
        const me = this, addCarnetwindow = me.getAddCarnetwindow();
        addCarnetwindow.destroy();
    },
    onRemoveTierspayantCompl: function (grid, rowIndex, colIndex) {
        const me = this;
        const store = grid.getStore();
        store.removeAt(colIndex);
        me.toRecalculate = true;

    },
    /* demande du 28/10 (point 9) : aucun pourcentage de tiers payant au-dela de 100 % (ni en dessous de 0) */
    tauxTiersPayantInvalide: function (form, grid) {
        const hors = function (v) {
            const n = Number(v);
            return v !== null && v !== undefined && v !== '' && (isNaN(n) || n > 100 || n < 0);
        };
        const champ = form.down('#intPOURCENTAGE');
        if (champ && hors(champ.getValue())) {
            return {champ: champ, msg: 'Le pourcentage du tiers payant principal (<b>' + Ext.String.htmlEncode(String(champ.getValue()))
                        + ' %</b>) ne peut pas dépasser 100 %.'};
        }
        let msg = null;
        if (grid) {
            grid.getStore().each(function (r) {
                if (!msg && hors(r.get('taux'))) {
                    msg = 'Le pourcentage du tiers payant <b>' + Ext.String.htmlEncode(r.get('tpFullName') || '') + '</b> ('
                            + Ext.String.htmlEncode(String(r.get('taux'))) + ' %) ne peut pas dépasser 100 %.';
                }
            });
        }
        return msg ? {champ: null, msg: msg} : null;
    },
    onBtnAddClientAssuranceClick: function () {
        const me = this;
        let form = me.getClientAssuranceForm(), grid = me.getTpComplementaireGrid();
        me.toRecalculate = true;
        const tauxInvalide = me.tauxTiersPayantInvalide(form, grid);
        if (tauxInvalide) {
            Ext.MessageBox.show({title: 'Pourcentage du tiers payant', width: 420, msg: tauxInvalide.msg,
                buttons: Ext.MessageBox.OK, icon: Ext.MessageBox.WARNING,
                fn: function () {
                    if (tauxInvalide.champ) {
                        tauxInvalide.champ.focus(true, 50);
                    }
                }});
            return;
        }
        if (form.isValid()) {
            let client = form.getValues();
            let record = new testextjs.model.caisse.ClientAssurance(client);
            let tiersPayants = [];
            let storeTp = grid.getStore();

            if (storeTp.getRange()) {
                Ext.each(storeTp.getRange(), function (item) {
                    tiersPayants.push({
                        "compteTp": item.get('compteTp'),
                        "lgTIERSPAYANTID": item.get('lgTIERSPAYANTID'),
                        "numSecurity": item.get('numSecurity'),
                        "order": item.get('order'),
                        "taux": item.get('taux'),
                        "bIsAbsolute": item.get('bIsAbsolute'),
                        "dbPLAFONDENCOURS": item.get('dbPLAFONDENCOURS'),
                        "tpFullName": item.get('tpFullName')

                    });
                });
            }
            let datas = {
                "bIsAbsolute": record.get('bIsAbsolute'),
                "dbPLAFONDENCOURS": record.get('dbPLAFONDENCOURS'),
                "dblQUOTACONSOMENSUELLE": record.get('dblQUOTACONSOMENSUELLE'),
                "dtNAISSANCE": record.get('dtNAISSANCE'),
                "intPOURCENTAGE": record.get('intPOURCENTAGE'),
                "intPRIORITY": record.get('intPRIORITY'),
                "lgCATEGORIEAYANTDROITID": record.get('lgCATEGORIEAYANTDROITID'),
                "lgCLIENTID": record.get('lgCLIENTID'),
                "lgCOMPANYID": record.get('lgCOMPANYID'),
                "lgRISQUEID": record.get('lgRISQUEID'),
                "lgTIERSPAYANTID": record.get('lgTIERSPAYANTID'),
                "lgTYPECLIENTID": record.get('lgTYPECLIENTID'),
                "lgVILLEID": record.get('lgVILLEID'),
                "strADRESSE": record.get('strADRESSE'),
                /* plan du 21/11, point 7 : telephone saisi dans « Modifier infos client » */
                "strTELEPHONE": client.strTELEPHONE === undefined ? null : client.strTELEPHONE,
                "strCODEPOSTAL": record.get('strCODEPOSTAL'),
                "strFIRSTNAME": record.get('strFIRSTNAME'),
                "strLASTNAME": record.get('strLASTNAME'),
                "compteTp": record.get('compteTp'),
                "strNUMEROSECURITESOCIAL": record.get('strNUMEROSECURITESOCIAL'),
                "strSEXE": record.get('strSEXE'),
                "tiersPayants": tiersPayants
            };
            // L'envoi est nomme afin de pouvoir etre rejoue tel quel apres confirmation d'un
            // doublon d'identite signale par le serveur.
            const envoyer = function () {
                const progress = Ext.MessageBox.wait('Veuillez patienter . . .', 'En cours de traitement!');
                Ext.Ajax.request({
                    method: 'POST',
                    headers: {'Content-Type': 'application/json'},
                    url: '../api/v1/client/add/assurance',
                    params: Ext.JSON.encode(datas),
                    success: function (response, options) {
                        progress.hide();
                        const result = Ext.JSON.decode(response.responseText, true);
                        if (result.success) {
                            me.onBtnCancelAssClient();
                            let recordR = new testextjs.model.caisse.ClientAssurance(result.data);
                            if (me.getCurrent() && !me.getAncienTierspayant()) {
                                /* video du 13/11 : client CREE alors que la vente existe deja (produit saisi avant) :
                                   il est rattache a la vente comme un client trouve par la recherche */
                                me.choisirClientAssurance(recordR);
                            } else if (me.getCurrent()) {
                                me.client = recordR;
                                me.removetierspayanttp(me.getAncienTierspayant(), record.get('lgTIERSPAYANTID'));
                            } else {
                                me.client = recordR;
                                me.onNewClientAssurance();
                            }

                        } else if (result.doublonClient) {
                            me.confirmerDoublonClient(result, datas, envoyer);
                        } else {
                            Ext.MessageBox.show({
                                title: 'Message d\'erreur',
                                width: 550,
                                msg: result.msg,
                                buttons: Ext.MessageBox.OK,
                                icon: Ext.MessageBox.ERROR

                            });
                        }

                    },
                    failure: function (response, options) {
                        progress.hide();
                        Ext.Msg.alert("Message", 'Erreur du serveur ' + response.status);
                    }

                });
            };
            envoyer();
        }

    },
    /**
     * Le serveur a trouve un ou plusieurs clients actifs portant deja cette identite.
     * On les nomme et on demande confirmation, plutot que de creer un second enregistrement
     * en silence. « Non » laisse le formulaire ouvert : l'utilisateur peut aller chercher
     * le client existant au lieu d'en creer un doublon.
     */
    confirmerDoublonClient: function (result, datas, renvoyer) {
        const items = (result.doublons || []).map(function (c) {
            /*
             * NOM puis PRENOMS, et non l'inverse.
             *
             * Dans cette base, « strFIRSTNAME » porte le NOM de famille et « strLASTNAME » les
             * prenoms : les colonnes portent des noms trompeurs. Les concatener dans l'ordre
             * apparent donnait « HERMANN NZI » au lieu de « NZI HERMANN ».
             */
            const identite = ((c.strFIRSTNAME || '') + ' ' + (c.strLASTNAME || '')).trim();
            // « Matricule » plutot que « code » : c'est le terme employe au comptoir.
            const matricule = c.strCODEINTERNE
                    ? ' (Matricule: ' + Ext.String.htmlEncode(c.strCODEINTERNE) + ')' : '';
            // L'assurance distingue deux homonymes mieux que tout le reste.
            const assurance = c.assurance ? ' de ' + Ext.String.htmlEncode(c.assurance) : '';
            return '<li>' + Ext.String.htmlEncode(identite) + matricule + assurance + '</li>';
        }).join('');
        Ext.MessageBox.show({
            title: 'Doublon possible',
            width: 550,
            msg: result.msg + '<ul style="margin: 6px 0 6px 18px;">' + items + '</ul>'
                    + 'Voulez-vous quand même créer un nouveau client ?',
            buttons: Ext.MessageBox.YESNO,
            icon: Ext.MessageBox.QUESTION,
            fn: function (btn) {
                if (btn === 'yes') {
                    // Rejoue le meme envoi, cette fois avec l'accord explicite de l'utilisateur.
                    datas.forcerCreation = true;
                    renvoyer();
                }
            }
        });
    },
    updateClientAssurance: function (clientData) {
        const me = this;
        me.client = new testextjs.model.caisse.ClientAssurance(clientData);
        me.getTpContainerForm().removeAll();
        me.buildtierspayantContainer();
        me.updateAssurerCmp();
        // retour Codex du 10/12 : les tiers payants ont change, le detail du dernier net ne vaut plus (reaffiche a Entree)
        me.afficherDetailTp(null);
        // cas 2 du 03/11 : les tiers-payants de la vente ont change (ajout / retrait) : les lignes sont rechargees
        // pour que les groupes de colonnes P.REF | TAUX suivent. Rien sans le parametre.
        if (me.prixRefCaisse && me.getCurrent()) {
            me.refresh();
        }
    },
    removetierspayanttp: function (tpId, _newTp) {
        const me = this, current = me.getCurrent();
        me.toRecalculate = true;
        if (current) {
            Ext.Ajax.request({
                method: 'PUT',
                headers: {'Content-Type': 'application/json'},
                url: '../api/v1/vente/tp/' + current.lgPREENREGISTREMENTID,
                params: Ext.JSON.encode({"typeVenteId": tpId,
                    "ayantDroitId": _newTp}),
                success: function (response, options) {
                    const result = Ext.JSON.decode(response.responseText, true);
                    /* journal appaul du 29/11 (A29-3) : un refus ne remplace plus le client par un client vide (l'ayant
                       droit cree ensuite partait sans identifiant : 405) ; le client enregistre reste, la vendeuse est avertie */
                    if (result && result.success && result.data) {
                        me.updateClientAssurance(result.data);
                    } else if (window.PrestigeToast) {
                        PrestigeToast.afficher((result && result.msg) || 'L’assurance de la vente n’a pas pu être mise à jour : vérifiez-la avant de terminer la vente.',
                                {niveau: 'erreur', titre: 'Assurance de la vente'});
                    }
                }
            });
        }
    },

    onBtnAddClientCarnteClick: function () {
        const me = this;
        let    form = me.getClientCarnetForm();
        if (form.isValid()) {
            const client = form.getValues();
            const record = new testextjs.model.caisse.ClientAssurance(client);
            const pourcentage = parseInt(record.get('intPOURCENTAGE'));
            if (pourcentage !== 0 && pourcentage !== 100) {
                Ext.MessageBox.show({
                    title: 'Message d\'erreur',
                    width: 400,
                    msg: "Vous devez saisir 100 ou 0",
                    buttons: Ext.MessageBox.OK,
                    icon: Ext.MessageBox.ERROR

                });
                return;
            }

            const datas = {
                "bIsAbsolute": record.get('bIsAbsolute'),
                "dbPLAFONDENCOURS": record.get('dbPLAFONDENCOURS'),
                "dblQUOTACONSOMENSUELLE": record.get('dblQUOTACONSOMENSUELLE'),
                "dtNAISSANCE": record.get('dtNAISSANCE'),
                "intPOURCENTAGE": record.get('intPOURCENTAGE'),
                "intPRIORITY": 1,
                "lgCATEGORIEAYANTDROITID": record.get('lgCATEGORIEAYANTDROITID'),
                "lgCLIENTID": record.get('lgCLIENTID'),
                "lgCOMPANYID": record.get('lgCOMPANYID'),
                "lgRISQUEID": record.get('lgRISQUEID'),
                "lgTIERSPAYANTID": record.get('lgTIERSPAYANTID'),
                "lgTYPECLIENTID": record.get('lgTYPECLIENTID'),
                "lgVILLEID": record.get('lgVILLEID'),
                "strADRESSE": record.get('strADRESSE'),
                "strCODEPOSTAL": record.get('strCODEPOSTAL'),
                "strFIRSTNAME": record.get('strFIRSTNAME'),
                "strLASTNAME": record.get('strLASTNAME'),
                "compteTp": record.get('compteTp'),
                "strNUMEROSECURITESOCIAL": record.get('strNUMEROSECURITESOCIAL'),
                "strSEXE": record.get('strSEXE'),
                "remiseId": record.get('remiseId')

            };
            const envoyer = function () {
                const progress = Ext.MessageBox.wait('Veuillez patienter . . .', 'En cours de traitement!');
                Ext.Ajax.request({
                    method: 'POST',
                    headers: {'Content-Type': 'application/json'},
                    url: '../api/v1/client/add/carnet',
                    params: Ext.JSON.encode(datas),
                    success: function (response, options) {
                        progress.hide();
                        const result = Ext.JSON.decode(response.responseText, true);
                        if (result.success) {
                            me.onBtnCancelCarnet();
                            let clientR = new testextjs.model.caisse.ClientAssurance(result.data);
                            if (me.getCurrent() && !me.getAncienTierspayant()) {
                                /* video du 13/11 : client carnet CREE sur une vente deja commencee : rattache a la vente */
                                me.choisirClientAssurance(clientR);
                                return;
                            }
                            me.client = clientR;
                            if (me.getCurrent()) {
                                if (me.getAncienTierspayant() && me.getAncienTierspayant() !== record.get('lgTIERSPAYANTID')) {
                                    me.removetierspayanttp(me.getAncienTierspayant(), record.get('lgTIERSPAYANTID'));
                                }
                            }

                            me.onClientAssuranceUpdate();
                        } else if (result.doublonClient) {
                            me.confirmerDoublonClient(result, datas, envoyer);
                        } else {
                            Ext.MessageBox.show({
                                title: 'Message d\'erreur',
                                width: 550,
                                msg: result.msg,
                                buttons: Ext.MessageBox.OK,
                                icon: Ext.MessageBox.ERROR

                            });
                        }

                    },
                    failure: function (response, options) {
                        progress.hide();
                        Ext.Msg.alert("Message", 'Erreur de création du client');
                    }

                });
            };
            envoyer();
        }

    },
    onAssociertpsClick: function () {
        const me = this;
        let grid = me.getTpComplementaireGrid();
        if (grid.getStore().getCount() <= 3) {
            me.createForm();
        }
    },
    createForm: function () {
        const me = this;
        let grid = me.getTpComplementaireGrid();
        /* retours de recette du 28/10 (M3) : la priorite proposee etait toujours 2, deja prise par une assurance du
           client ; on propose la premiere libre (1 est celle de l'assurance principale) */
        const prises = Ext.Array.map(grid.getStore().getRange(), function (r) {
            return parseInt(r.get('order'), 10);
        });
        let prioriteLibre = 2;
        while (prioriteLibre < 4 && prises.indexOf(prioriteLibre) >= 0) {
            prioriteLibre++;
        }
        let tierspayantss = new Ext.data.Store({
            idProperty: 'lgTIERSPAYANTID',
            fields: [
                {name: 'lgTIERSPAYANTID', type: 'string'},
                {name: 'strFULLNAME', type: 'string'}
            ],
            pageSize: null,
            autoLoad: false,
            proxy: {
                type: 'ajax',
                url: '../api/v1/client/tiers-payants',
                reader: {
                    type: 'json',
                    root: 'data',
                    totalProperty: 'total'
                }
            }
        });
        let form = Ext.create('Ext.window.Window',
                {

                    autoShow: true,
                    height: 240,
                    width: '60%',
                    modal: true,
                    title: 'Associer tiers-payant',
                    closeAction: 'hide',
                    closable: false,
                    maximizable: false,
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
                                    text: 'Enregistrer',
                                    handler: function (btn) {
                                        let _this = btn.up('window'), _form = _this.down('form');
                                        if (_form.isValid()) {
                                            grid.getStore().add(_form.getValues());
                                            form.destroy();
                                        }

                                    }
                                },
                                {
                                    xtype: 'button',
                                    iconCls: 'cancelicon',
                                    handler: function (btn) {
                                        form.destroy();
                                    },
                                    text: 'Annuler'

                                }
                            ]
                        }
                    ],
                    items: [{
                            xtype: 'form',
                            bodyPadding: 5,
                            layout: {
                                type: 'fit'

                            },
                            items: [
                                {
                                    xtype: 'fieldset',
                                    layout: {
                                        type: 'vbox',
                                        align: 'stretch'
                                    },
                                    collapsible: false,
                                    title: 'Information tiers-payant complémentaires',
                                    items: [
                                        {
                                            xtype: 'fieldcontainer',
                                            flex: 1, bodyPadding: 5, margin: '0 0 10 0',
                                            layout: {type: 'hbox', align: 'stretch'},
                                            items: [
                                                {
                                                    xtype: 'combobox',
                                                    margin: '0 0 5 0',
                                                    fieldLabel: 'Tiers.Payant',
                                                    name: 'lgTIERSPAYANTID',
                                                    flex: 1,
                                                    minChars: 2,
                                                    forceSelection: true,
                                                    store: tierspayantss,
                                                    valueField: 'lgTIERSPAYANTID',
                                                    displayField: 'strFULLNAME',
                                                    typeAhead: false,
                                                    allowBlank: false,
                                                    queryMode: 'remote',
                                                    emptyText: 'Choisir un tierspayant...',
                                                    listeners: {
                                                        'select': function (cmp) {
                                                            let form = cmp.up('form');
                                                            let tpName = form.query('hiddenfield:first');
                                                            let record = cmp.findRecord("lgTIERSPAYANTID", cmp.getValue());
                                                            tpName[0].setValue(record.get('strFULLNAME'));
                                                        }
                                                    }
                                                }
                                                , {xtype: 'splitter'},
                                                {
                                                    xtype: 'textfield',
                                                    fieldLabel: 'Matricule/SS',
                                                    margin: '0 0 5 0',
                                                    emptyText: 'Numéro de matricule ',
                                                    name: 'numSecurity',
                                                    flex: 1,
                                                    enableKeyEvents: true
                                                },
                                                {
                                                    xtype: 'hiddenfield',
                                                    name: 'tpFullName'
                                                },
                                                {
                                                    xtype: 'hiddenfield',
                                                    name: 'canRemove',
                                                    value: 1
                                                }

                                            ]
                                        },
                                        {
                                            xtype: 'fieldcontainer',
                                            flex: 1, bodyPadding: 5, margin: '0 0 10 0',
                                            layout: {type: 'hbox', align: 'stretch'},
                                            items: [
                                                {
                                                    xtype: 'numberfield',
                                                    flex: 1,
                                                    fieldLabel: 'Pourcentage',
                                                    margin: '0 0 5 0',
                                                    allowDecimals: false,
                                                    hideTrigger: true,
                                                    allowBlank: false,
                                                    name: 'taux',
                                                    maskRe: /[0-9]/,
                                                    emptyText: 'Pourcentage',
                                                    /* retour du cahier de recette (cas 5) : 0 % etait accepte */
                                                    validator: function (v) {
                                                        const n = Number(v);
                                                        return (n >= 1 && n <= 100) || 'Taux de 1 à 100 % seulement';
                                                    }
                                                }
                                                , {xtype: 'splitter'},
                                                {
                                                    xtype: 'numberfield',
                                                    hideTrigger: true,
                                                    flex: 1,
                                                    margin: '0 0 5 0',
                                                    allowDecimals: false,
                                                    fieldLabel: 'Plafond.Vente',
                                                    name: 'dblQUOTACONSOMENSUELLE', minValue: 0,
                                                    emptyText: 'Plafond.Vente'
                                                }

                                            ]
                                        },
                                        {
                                            xtype: 'fieldcontainer',
                                            flex: 1, bodyPadding: 5, margin: '0 0 10 0',
                                            layout: {type: 'hbox', align: 'stretch'},
                                            items: [
                                                {
                                                    xtype: 'numberfield',
                                                    flex: 1,
                                                    margin: '0 0 5 0',
                                                    hideTrigger: true,
                                                    allowDecimals: false,
                                                    fieldLabel: 'Plafond.Encours',
                                                    name: 'dbPLAFONDENCOURS', minValue: 0,
                                                    maxValue: 100,
                                                    maskRe: /[0-100.]/,
                                                    emptyText: 'Plafond.Encours'
                                                },
                                                {xtype: 'splitter'}, {xtype: 'splitter'}, {xtype: 'splitter'},
                                                {
                                                    xtype: 'checkbox',
                                                    boxLabel: 'Le plafond est-il absolu ?',
                                                    labelAlign: 'right',
                                                    flex: 1,
                                                    height: 30,
                                                    name: 'bIsAbsolute'
//                                                    checked: false

                                                },
                                                {
                                                    xtype: 'numberfield',
                                                    name: 'order',
                                                    maskRe: /[2-4]/,
                                                    fieldLabel: 'Priorité',
                                                    value: prioriteLibre,
                                                    /* retour du cahier de recette (cas 5) : une priorite deja portee
                                                       par une autre assurance du client est refusee ici */
                                                    validator: function (v) {
                                                        const n = Number(v);
                                                        if (!(n >= 2 && n <= 4)) {
                                                            return 'Priorité de 2 à 4 seulement';
                                                        }
                                                        return prises.indexOf(n) < 0 || 'Priorité ' + n + ' déjà portée par une autre assurance';
                                                    }
                                                }
                                            ]
                                        }
                                    ]
                                }
                            ]
                        }

                    ]
                });
    },

    createAyantDroitForm: function () {
        const me = this, client = me.getClient();
        if (!client) {
            return false;
        }

        const villeStore = new Ext.data.Store({
            idProperty: 'lgVILLEID',
            fields: [
                {name: 'lgVILLEID', type: 'string'},
                {name: 'strName', type: 'string'}
            ],
            pageSize: null,
            autoLoad: true,
            proxy: {
                type: 'ajax',
                url: '../api/v1/common/villes',
                reader: {
                    type: 'json',
                    root: 'data',
                    totalProperty: 'total'
                }
            }
        });
        const form = Ext.create('Ext.window.Window',
                {

                    autoShow: true,
                    height: 340,
                    width: 600,
                    modal: true,
                    title: "Ajout d'ayant droit",
                    closeAction: 'hide',
                    closable: false,
                    maximizable: false,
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
                                    text: 'Enregistrer',
                                    handler: function (btn) {
                                        const _this = btn.up('window'), _form = _this.down('form');
                                        /* A29-3 : jamais d'envoi sans identifiant de client (POST ayant-droits/ : 405) */
                                        if (!client.get('lgCLIENTID')) {
                                            const texte = 'Le client de la vente n’est plus reconnu : rechoisissez-le, puis recommencez.';
                                            if (window.PrestigeToast) {
                                                PrestigeToast.afficher(texte, {niveau: 'erreur', titre: 'Ayant droit'});
                                            } else {
                                                Ext.Msg.alert('Ayant droit', texte);
                                            }
                                            return;
                                        }
                                        if (_form.isValid()) {
                                            const progress = Ext.MessageBox.wait('Veuillez patienter . . .', 'En cours de traitement!');
                                            Ext.Ajax.request({
                                                method: 'POST',
                                                headers: {'Content-Type': 'application/json'},
                                                url: '../api/v1/client/ayant-droits/' + encodeURIComponent(client.get('lgCLIENTID')),
                                                params: Ext.JSON.encode(_form.getValues()),
                                                success: function (response, options) {
                                                    progress.hide();
                                                    const result = Ext.JSON.decode(response.responseText, true);
                                                    if (result.success) {
                                                        form.destroy();
                                                        me.onBtnCancelBtnAyantDroit();
                                                        let ayant = result.data;
                                                        me.ayantDroit = ayant;
                                                        me.getNomAyantDroit().setValue(ayant.strFIRSTNAME);
                                                        me.getPrenomAyantDroit().setValue(ayant.strLASTNAME);
                                                        me.getNumAyantDroit().setValue(ayant.strNUMEROSECURITESOCIAL);
                                                    } else {
                                                        Ext.MessageBox.show({
                                                            title: 'Message d\'erreur',
                                                            width: 550,
                                                            msg: result.msg,
                                                            buttons: Ext.MessageBox.OK,
                                                            icon: Ext.MessageBox.ERROR

                                                        });
                                                    }

                                                },
                                                failure: function (response, options) {
                                                    progress.hide();
                                                    Ext.Msg.alert("Message", 'server-side failure with status code' + response.status);
                                                }

                                            });
                                        }


                                    }
                                },
                                {
                                    xtype: 'button',
                                    iconCls: 'cancelicon',
                                    handler: function (btn) {
                                        form.destroy();
                                    },
                                    text: 'Annuler'

                                }
                            ]
                        }
                    ],
                    items: [{
                            xtype: 'form',
                            bodyPadding: 5,
                            layout: {
                                type: 'fit'

                            },
                            items: [
                                {
                                    xtype: 'fieldset',
                                    title: 'Ayant.Droits',
                                    defaultType: 'textfield',
                                    defaults: {
                                        anchor: '100%'
                                    },
                                    items: [
                                        {
                                            xtype: 'textfield',
                                            fieldLabel: 'Nom',
                                            emptyText: 'Nom',
                                            name: 'strFIRSTNAME',
                                            itemId: 'strFIRSTNAME',
                                            height: 30, flex: 1,
                                            allowBlank: false,
                                            enableKeyEvents: true,
                                            listeners: {
                                                afterrender: function (field) {
                                                    field.focus(false, 100);
                                                }
                                            }

                                        },
                                        {
                                            xtype: 'textfield',
                                            fieldLabel: 'Prénom',
                                            emptyText: 'Prénom',
                                            name: 'strLASTNAME',
                                            height: 30, flex: 1,
                                            allowBlank: false,
                                            enableKeyEvents: true

                                        },
                                        {
                                            xtype: 'textfield',
                                            fieldLabel: 'Matricule/SS',
                                            emptyText: 'Numéro de matricule ',
                                            name: 'strNUMEROSECURITESOCIAL',
                                            height: 30, flex: 1,
                                            enableKeyEvents: true

                                        },
                                        {
                                            xtype: "radiogroup",
                                            fieldLabel: "Genre",
                                            allowBlank: true,
                                            vertical: true,
                                            flex: 1,
                                            items: [
                                                {boxLabel: 'Féminin', name: 'strSEXE', inputValue: 'F'},
                                                {boxLabel: 'Masculin', name: 'strSEXE', inputValue: 'M'}
                                            ]
                                        },
                                        {
                                            xtype: 'datefield',
                                            fieldLabel: 'Date.Naiss',
                                            emptyText: 'Date de naissance',
                                            name: 'dtNAISSANCE',
                                            height: 30, flex: 1,
                                            submitFormat: 'Y-m-d',
                                            format: 'd/m/Y',
                                            maxValue: new Date(),
                                            enableKeyEvents: true

                                        },
                                        {
                                            xtype: 'combobox',
                                            fieldLabel: 'Ville',
                                            hidden: true, /* plan du 29/11, point 3 : zone ville sans importance, masquee */
                                            flex: 1,
                                            height: 30,
                                            minChars: 2,
                                            name: 'lgVILLEID',
                                            forceSelection: true,
                                            store: villeStore,
                                            valueField: 'lgVILLEID',
                                            displayField: 'strName',
                                            queryMode: 'remote',
                                            emptyText: 'Choisir une ville...'
                                        }
                                    ]
                                }
                            ]
                        }

                    ]
                });
    },
    onAyantDroitGridRowSelect: function (g, record) {
        const me = this;
        me.ayantDroit = record[0].data;
        me.onSelectAyantDroit();
    },
    onSelectAyantDroit: function () {
        const me = this;
        const ayantDroit = me.getAyantDroit();
        if (ayantDroit) {
            me.getNomAyantDroit().setValue(ayantDroit.strFIRSTNAME);
            me.getPrenomAyantDroit().setValue(ayantDroit.strLASTNAME);
            me.getNumAyantDroit().setValue(ayantDroit.strNUMEROSECURITESOCIAL);
        }

        me.onBtnCancelBtnAyantDroit();
    },
    onBtnClientAyantDroitClick: function (grid, rowIndex, colIndex) {
        const me = this;
        const record = grid.getStore().getAt(colIndex);
        me.ayantDroit = record.data;
        me.onSelectAyantDroit();
    },
    buildRecord: function (array, tp) {
        let e = array;
        Ext.each(array, function (tierpayantRecord) {

            if (tierpayantRecord.lgTIERSPAYANTID === tp) {
                e = Ext.Array.remove(array, tierpayantRecord);
                return false;
            }

        });
        return e;
    },
    buildtierspayantContainer: function (typeVente) {
        var me = this, tpContainerForm = me.getTpContainerForm(), client = me.getClient();
        var tierspayants = client ? client.get('preenregistrementstp') : null;
        /* retours du 10/10 : un tiers payant incomplet (vente sans client) donnait « TPundefined / undefined% » */
        var complets = Ext.Array.filter(Ext.isArray(tierspayants) ? tierspayants : [], function (item) {
            return item && typeof item === 'object' && item.compteTp && item.order !== undefined && item.taux !== undefined;
        });
        if (!complets.length && (!client || !client.get('lgCLIENTID'))) {
            tpContainerForm.add({xtype: 'component', itemId: 'clientAbsent', margin: '4 0',
                html: '<span class="vente-client-absent" style="color:#b42318;font-weight:bold">\u26A0 Client absent de cette vente : '
                        + 'recherchez le client (nom puis Entrée) avant de continuer.</span>'});
            return;
        }
        Ext.each(complets, function (item) {
            var cmp = me.buildCmp(item, typeVente);
            tpContainerForm.add(cmp);
        });
        me.buildBtnAddTierspayant();
    },
    buildBtnAddTierspayant: function () {
        var me = this, tpContainerForm = me.getTpContainerForm(), client = me.getClient(),
                typeVente = me.getTypeVenteCombo().getValue();
        if (typeVente === '2') {
            var tierspayants = client.get('tiersPayants');
            if (tierspayants.length > 1) {

                const btnAddTp = {
                    xtype: 'button',
                    text: 'Ajouter une Assurance complémentaire',
                    icon: 'resources/images/icons/fam/add.png',
                    margin: '35 5 5 5',
                    style: 'background-color:green !important;border-color:green !important; background:green !important;',
                    handler: function (btn) {
                        let newStore = Array.from(tierspayants);
                        let items = tpContainerForm.items;
                        Ext.each(items.items, function (item) {
                            // Recherche par itemId : la position des enfants du bloc n'est pas stable.
                            const champTp = me.champDuBlocTp(item, 'hiddenfield', 'lgTIERSPAYANTID');
                            if (champTp) {
                                newStore = me.buildRecord(newStore, champTp.getValue());
                            }
                        });
                        let tpclientStore = new Ext.data.Store({
                            model: 'testextjs.model.caisse.ClientTiersPayant',
                            data: newStore,
                            pageSize: null,
                            autoLoad: false,
                            proxy: {
                                type: 'memory',
                                reader: {
                                    model: 'testextjs.model.caisse.ClientTiersPayant',
                                    type: 'json'
                                }
                            }
                        });
                        let slectedRecord = null;
                        let form = Ext.create('Ext.window.Window',
                                {

                                    autoShow: true,
                                    height: 230,
                                    width: 500,
                                    modal: true,
                                    title: "TIERS-PAYANTS ASSOCIES",
                                    closeAction: 'hide',
                                    closable: true,
                                    maximizable: false,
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
                                                    handler: function (btn) {
                                                        if (slectedRecord) {
                                                            var parent = btn.up('window');
                                                            var field = parent.down('numberfield');
                                                            slectedRecord.set('taux', field.getValue());
                                                            var record = slectedRecord.data;
                                                            var cmp = me.buildCmp(record);
                                                            tpContainerForm.insert(items.length - 1, cmp);
                                                            me.addtierspayant(slectedRecord.get('compteTp'), field.getValue());
                                                            form.destroy();
                                                        }

                                                    },
                                                    text: 'Valider'

                                                },
                                                {
                                                    xtype: 'button',
                                                    handler: function (btn) {
                                                        form.destroy();
                                                    },
                                                    text: 'Annuler'

                                                }
                                            ]
                                        }
                                    ],
                                    items: [{
                                            xtype: 'form',
                                            bodyPadding: 5,
                                            layout: {
                                                type: 'fit'

                                            },
                                            items: [
                                                {
                                                    xtype: 'fieldset',
                                                    title: 'Tiers-payans',
                                                    defaultType: 'textfield',
                                                    defaults: {
                                                        anchor: '100%'
                                                    },
                                                    items: [
                                                        {
                                                            xtype: 'combobox',
                                                            fieldLabel: 'Tiers-payant',
                                                            flex: 1,
                                                            height: 30,
                                                            minChars: 2,
                                                            forceSelection: true,
                                                            store: tpclientStore,
                                                            name: 'compteTp',
                                                            valueField: 'compteTp',
                                                            displayField: 'tpFullName',
                                                            queryMode: 'remote',
                                                            allowBlank: false,
                                                            emptyText: 'Choisir un tiers-payant...',
                                                            listeners: {
                                                                select: function (field) {
                                                                    const parent = field.up('fieldset');
                                                                    const numberField = parent.down('numberfield');
                                                                    const record = field.findRecord("compteTp", field.getValue());
                                                                    slectedRecord = record;
                                                                    numberField.setValue(record.get('taux'));
                                                                    numberField.focus(false, 50);
                                                                }
                                                            }
                                                        },
                                                        {
                                                            xtype: 'numberfield',
                                                            fieldLabel: 'Pourcentage',
                                                            name: 'taux',
                                                            height: 30, flex: 1,
                                                            allowDecimals: false,
                                                            hideTrigger: true,
                                                            allowBlank: false,
                                                            minValue: 1,
                                                            maxValue: 100,
                                                            maskRe: /[1-100.]/,
                                                            enableKeyEvents: true,
                                                            listeners: {
                                                                specialKey: function (field, e, options) {
                                                                    if (e.getKey() === e.ENTER) {
                                                                        if (slectedRecord) {
                                                                            slectedRecord.set('taux', field.getValue());
                                                                            let record = slectedRecord.data;
                                                                            let cmp = me.buildCmp(record);
                                                                            tpContainerForm.insert(items.length - 1, cmp);
                                                                            me.addtierspayant(slectedRecord.get('compteTp'), field.getValue());
                                                                            form.destroy();
                                                                        }


                                                                    }
                                                                }
                                                            }

                                                        }

                                                    ]
                                                }
                                            ]
                                        }

                                    ]
                                });
                    }
                };
                tpContainerForm.add(btnAddTp);
            }
        }

    },
    /**
     * Etat du plafond d'un compte carnet.
     *
     * Attention au nommage historique des colonnes : le VRAI encours du compte est
     * db_CONSOMMATION_MENSUELLE - c'est elle que la cloture d'une vente incremente et que la
     * fiche tiers payant affiche dans sa colonne Encours - tandis que db_PLAFOND_ENCOURS est le
     * PLAFOND de consommation du compte (celui du blocage bCANBEUSE cote serveur). L'ecran
     * lisait db_PLAFOND_ENCOURS comme un encours : il restait a 0 apres chaque vente.
     *
     * Un plafond a zero, absent ou nul veut dire « pas de plafond » : le compte n'est alors jamais
     * signale comme atteint, sans quoi tous les carnets sans plafond declencheraient l'alerte.
     */
    etatDuPlafondCarnet: function (record) {
        const encours = Number(record.dbCONSOMMATIONMENSUELLE || 0);
        // Plafond affiche : celui du COMPTE du client (champ « Plafond.Encours » de sa fiche
        // carnet) s'il est pose, sinon le plafond CREDIT de la fiche du tiers payant (plafond
        // global de l'organisme). Sans l'un ni l'autre : « aucun ».
        const plafond = Number(record.dbPLAFONDENCOURS || 0) > 0
                ? Number(record.dbPLAFONDENCOURS)
                : Number(record.dblPLAFONDCREDIT || 0);
        const sansPlafond = !(plafond > 0);
        return {
            encours: encours,
            plafond: plafond,
            sansPlafond: sansPlafond,
            atteint: !sansPlafond && encours >= plafond
        };
    },

    montantCarnet: function (v) {
        // Espace insecable : le « F » ne doit jamais passer seul a la ligne sous le montant.
        return Ext.util.Format.number(v, '0,000') + ' F';
    },

    /**
     * Une information du compte carnet (icone + libelle + valeur), en police agrandie : ces montants
     * se lisent de loin par la caissiere, sur la meme ligne que le numero de bon.
     */
    texteInfoCarnet: function (icone, libelle, valeur, couleur) {
        return '<img src="resources/images/icons/fam/' + icone + '" style="vertical-align:-2px;margin-right:5px;">'
                + '<span style="font-size:15px;font-weight:bold;color:#333;">' + libelle + ' : </span>'
                + '<span style="font-size:17px;font-weight:800;color:' + couleur + ';">' + valeur + '</span>';
    },

    /**
     * Champs « Encours / Plafond / Caution » du compte carnet, places sur la MEME ligne que le numero
     * de bon (l'espace a droite du bouton Retirer etait perdu), avec l'avertissement quand le plafond
     * est atteint. Uniquement en carnet : la vente assurance n'a pas de compte a plafonner ainsi.
     */
    champsCompteCarnet: function (record) {
        const me = this;
        const etat = me.etatDuPlafondCarnet(record);
        const items = [{
                xtype: 'displayfield',
                hideLabel: true,
                flex: 1,
                itemId: 'encoursCarnet' + record.order,
                margin: '0 10 0 0',
                // Encours en VERT (retour d'officine) ; il passe au rouge quand le plafond est atteint.
                value: me.texteInfoCarnet('cash.png', 'Encours',
                        me.montantCarnet(etat.encours), etat.atteint ? 'red' : '#1E8449')
            }, {
                xtype: 'displayfield',
                hideLabel: true,
                flex: 1,
                itemId: 'plafondCarnet' + record.order,
                margin: '0 10 0 0',
                // Les valeurs de plafond sont en ROUGE (retour d'officine).
                value: me.texteInfoCarnet('chart_bar.png', 'Plafond',
                        etat.sansPlafond ? 'aucun' : me.montantCarnet(etat.plafond), '#C0392B')
            },
            // Plafond par vente (celui de la fiche tiers payant, herite sur le compte) : distinct du
            // plafond de consommation ci-dessus, il borne chaque passage en caisse. Affiche seulement
            // s'il est pose, avec la meme presentation qu'en vente assurance.
            ...me.champPlafondVenteAssurance(record), {
                // Caution du compte (celle du menu « Gestion de cautions carnet », pas le champ de la
                // fiche tiers payant) : le champ reste cache tant que la requete lancee au rendu n'a
                // pas confirme qu'une caution existe pour ce compte.
                xtype: 'displayfield',
                hideLabel: true,
                flex: 1,
                hidden: true,
                itemId: 'cautionCarnet' + record.order,
                margin: '0 10 0 0',
                listeners: {
                    afterrender: function (champ) {
                        me.rappelerCautionCarnet(champ, record);
                    }
                }
            }];
        return items;
    },

    /**
     * Avertissement du compte carnet (plafond atteint) : sur la ligne du numero de bon, a sa droite —
     * sous les infos encours/plafonds de la ligne du dessus, sans ligne supplementaire (retour
     * d'officine). Rien n'est rendu tant qu'il n'y a pas de message.
     */
    ligneAlerteCarnet: function (record) {
        const me = this;
        const etat = me.etatDuPlafondCarnet(record);
        if (!etat.atteint) {
            return [];
        }
        return [{
                xtype: 'displayfield',
                hideLabel: true,
                flex: 1,
                itemId: 'alertePlafond' + record.order,
                cls: 'vp-alerte-plafond',
                margin: '0 0 0 20',
                value: 'attention!!! ce client payera en especes'
            }];
    },

    /**
     * Rappel du plafond vente en vente assurance, a droite du bouton Retirer de chaque tiers
     * payant : uniquement quand un plafond est pose sur le compte (0 = pas de plafond, rien ne
     * s'affiche). Contrairement au carnet, on ne rappelle QUE le plafond.
     */
    champPlafondVenteAssurance: function (record) {
        const me = this;
        const plafond = Number(record.dblPLAFOND || 0);
        if (!(plafond > 0)) {
            return [];
        }
        return [{
                xtype: 'displayfield',
                hideLabel: true,
                flex: 1.2,
                itemId: 'plafondVenteTp' + record.order,
                margin: '0 5 0 0',
                fieldStyle: 'white-space:nowrap;',
                // Valeur de plafond : en rouge, comme les autres plafonds de l'ecran de vente.
                value: me.texteInfoCarnet('chart_bar.png', 'Plafond vente',
                        me.montantCarnet(plafond), '#C0392B')
            }];
    },

    /**
     * Interroge les cautions du compte carnet et affiche le solde si une caution existe ; sans
     * caution, le champ reste invisible. Best-effort : un echec de la requete laisse simplement la
     * ligne sans rappel de caution.
     */
    rappelerCautionCarnet: function (champ, record) {
        const me = this;
        Ext.Ajax.request({
            method: 'GET',
            url: '../api/v1/cautions',
            /* 24/12 : une caution informative ne paie pas les ventes, elle n'est pas rappelee ici */
            params: {tiersPayantId: record.lgTIERSPAYANTID, type: 'DEDUCTIBLE', start: 0, limit: 20},
            success: function (response) {
                const result = Ext.JSON.decode(response.responseText, true);
                const cautions = (result && result.data) || [];
                if (!cautions.length || champ.isDestroyed) {
                    return;
                }
                let solde = 0;
                Ext.each(cautions, function (c) {
                    solde += Number(c.montant || 0);
                });
                champ.setValue(me.texteInfoCarnet('argent.png', 'Caution',
                        me.montantCarnet(solde), solde > 0 ? '#1E8449' : 'red'));
                champ.show();
            }
        });
    },

    buildCmp: function (record, typeVenteForce) {
        let percent = '30%';
        // typeVenteForce : fourni par le rechargement d'une vente existante, ou la combo type de
        // vente n'est pas encore repositionnee (rappel asynchrone) au moment de construire le bloc.
        let me = this, typeVente = typeVenteForce || me.getTypeVenteCombo().getValue();
        const carnet = (typeVente === '3');
        if (carnet) {
            // Un seul compte en carnet : toute la largeur, pour loger encours, plafond et caution
            // sur la ligne du numero de bon au lieu d'une ligne supplementaire.
            percent = '100%';
        } else if (Number(record.dblPLAFOND || 0) > 0) {
            // Assurance avec plafond vente : un peu plus large, pour que le rappel du plafond
            // tienne a droite du bouton Retirer sans ecraser le champ du numero de bon.
            percent = '40%';
        }
        const cmp = {
            xtype: 'container',
            width: percent,
            margin: '0 10 0 0',
            layout: {type: 'vbox', align: 'stretch'},
            items: [
                {
                    xtype: 'fieldcontainer',
                    layout: {type: 'hbox', align: 'middle'},
                    items: [{
                            xtype: 'displayfield',
                            fieldLabel: 'TP' + record.order,
                            // En carnet : largeur au plus juste pour que le taux reste COLLE au nom
                            // du compte, et que les infos (encours/plafonds) occupent la droite de
                            // cette meme ligne (retour d'officine). Retour du 05/11 : en assurance aussi,
                            // le nom prend sa largeur naturelle (bornee) et le taux le suit.
                            ...(carnet ? {width: 320} : {maxWidth: 300}),
                            labelWidth: 30,
                            fieldStyle: "color:blue;font-weight:bold;",
                            value: record.tpFullName,
                            margin: '0 10 0 0'
                        },
                        {
                            xtype: 'displayfield',
                            fieldLabel: 'Taux:',
                            ...(carnet ? {width: 120} : {width: 90}),
                            labelWidth: 30,
                            name: 'taux' + record.order,
                            itemId: 'taux' + record.order,
                            fieldStyle: "color:blue;font-weight:bold;",
                            value: record.taux + '%',
                            margin: '0 10 0 0'
                        },
                        // Compte carnet : encours, plafond, plafond vente et caution a DROITE de la
                        // ligne du tiers payant (retour d'officine)
                        ...(carnet ? me.champsCompteCarnet(record) : [])]
                }
                ,
                {
                    xtype: 'fieldcontainer',
                    layout: {type: 'hbox', align: 'middle'},
                    items: [{
                            xtype: 'textfield',
                            fieldLabel: 'Numéro de bon:',
                            allowBlank: true,
                            labelWidth: 100,
                            name: 'refBon' + record.order,
                            itemId: 'refBon' + record.order,
                            // En carnet le conteneur occupe toute la largeur : le champ garde une
                            // largeur raisonnable et laisse la place aux infos du compte a sa droite
                            // (raccourci — retour d'officine : la zone etait trop longue).
                            ...(carnet ? {width: 380} : {flex: 1}),
                            height: 30,
                            margin: '0 10 0 0',
                            value: record.numBon,
                            listeners: {
                                afterrender: function (field) {
                                    field.focus(false, 100);
                                },
                                specialkey: function (field, e) {
                                    if (e.getKey() === e.ENTER) {
                                        e.stopEvent();
                                        me.bonSuivantOuProduit(field);
                                    }
                                }
                            }
                        },
                        /* demande du 28/10 (point 8) : numero de bon genere par le serveur */
                        {
                            xtype: 'button',
                            text: 'Générer',
                            iconCls: 'ic7 ic7-generer', /* plan du 21/11, point 7.1 (retour du 22/11 : icones restantes) */
                            cls: 'ordo-btn', /* retour du 25/11 : plus de bouton bleu ExtJS (nouveau style) */
                            itemId: 'genererBon' + record.order,
                            tooltip: 'Générer un numéro de bon',
                            margin: '0 10 0 0',
                            handler: function (btn) {
                                const champ = btn.up('fieldcontainer').down('#refBon' + record.order);
                                btn.disable();
                                Ext.Ajax.request({
                                    method: 'GET',
                                    url: '../api/v1/vente/numero-bon/' + encodeURIComponent(record.lgTIERSPAYANTID || ''),
                                    callback: function () {
                                        if (!btn.destroyed) {
                                            btn.enable();
                                        }
                                    },
                                    success: function (response) {
                                        const r = Ext.JSON.decode(response.responseText, true) || {};
                                        if (r.success && r.numBon) {
                                            champ.setValue(r.numBon);
                                            champ.focus(true, 50);
                                        } else {
                                            Ext.MessageBox.alert('Numéro de bon', r.msg || 'Aucun numéro de bon n\'a pu être généré.');
                                        }
                                    },
                                    failure: function (response) {
                                        Ext.MessageBox.alert('Numéro de bon', 'Le serveur n\'a pas répondu (' + response.status + ').');
                                    }
                                });
                            }
                        },
                        // Retirer : pas en carnet (retour d'officine) — le compte unique du carnet
                        // se remplace en rappelant un autre client, il ne se « retire » pas.
                        ...(carnet ? [] : [{
                                xtype: 'button',
                                text: 'Retirer',
                                iconCls: 'ic7 ic7-retirer', /* plan du 21/11, point 7.1 (retour du 22/11 : icones restantes) */
                                cls: 'ordo-btn', /* retour du 25/11 : plus de bouton bleu ExtJS (nouveau style) */
                                margin: '0 10 0 0',
                                handler: function (btn) {
                                    const cp = btn.up('fieldcontainer');
                                    const container = cp.up('container');
                                    const compteTp = container.query('hiddenfield:first');
                                    me.removetierspayant(compteTp[0].value);
                                    container.destroy();
                                }
                            }]),
                        // Carnet : l'eventuel avertissement (plafond atteint) occupe la droite de la
                        // ligne du bon, sous les infos de la ligne du dessus — pas de ligne en plus.
                        // Assurance : rappel du plafond vente, seulement s'il est pose.
                        ...(carnet ? me.ligneAlerteCarnet(record) : me.champPlafondVenteAssurance(record))
                    ]
                },
                {
                    xtype: 'hiddenfield',
                    name: 'compteTp' + record.order,
                    itemId: 'compteTp' + record.order,
                    value: record.compteTp
                },
                {
                    xtype: 'hiddenfield',
                    name: 'lgTIERSPAYANTID' + record.order,
                    itemId: 'lgTIERSPAYANTID' + record.order,
                    value: record.lgTIERSPAYANTID
                },

                {
                    xtype: 'numberfield',
                    itemId: 'tauxValeur' + record.order,
                    value: record.taux,
                    hidden: true
                },
                {
                    xtype: 'hiddenfield',
                    name: 'cmu' + record.order,
                    itemId: 'cmu' + record.order,
                    value: record.cmu
                }
            ]
        };
        return cmp;
    },
    /*
     * Ticket synthetique de la prevente : montants selon le type de vente et QR code qui rappelle la vente
     * a la caisse, sans les produits. Propose a l'enregistrement, et disponible en reimpression depuis
     * la liste des preventes (meme route). L'ecran a deja ete remis a zero quand la question se pose :
     * l'identifiant est donc capture avant.
     */
    proposerTicketPrevente: function (venteId, numero) {
        if (!venteId) {
            return;
        }
        /* demande du 28/10 (point 4) : le numero de la prevente figure dans la question */
        Ext.MessageBox.confirm('Ticket de prévente', 'Voulez-vous imprimer le ticket de la prévente'
                + (numero ? ' n° <b>' + Ext.String.htmlEncode(numero) + '</b>' : '') + ' ?', function (choix) {
            if (choix !== 'yes') {
                return;
            }
            const attente = Ext.MessageBox.wait('Impression du ticket . . .', 'Veuillez patienter');
            Ext.Ajax.request({
                method: 'POST',
                headers: {'Content-Type': 'application/json'},
                url: '../api/v1/vente/ticket/prevente/' + venteId,
                success: function (response) {
                    attente.hide();
                    const lu = Ext.JSON.decode(response.responseText, true);
                    if (!lu || !lu.success) {
                        Ext.MessageBox.show({title: 'Ticket de prévente', width: 420,
                            msg: (lu && lu.msg) || 'L\'impression n\'a pas abouti.',
                            buttons: Ext.MessageBox.OK, icon: Ext.MessageBox.ERROR});
                    }
                },
                failure: function (response) {
                    attente.hide();
                    Ext.MessageBox.show({title: 'Ticket de prévente', width: 420,
                        msg: 'Le serveur n\'a pas répondu (' + response.status + ').',
                        buttons: Ext.MessageBox.OK, icon: Ext.MessageBox.ERROR});
                }
            });
        });
    },

    closePrevente: function () {
        const me = this;
        /* plan du 29/11, point 10 : prevente vide a l'ecran (F2 ou clic), rien a cloturer */
        if (!me.getCurrent() || !me.getCurrent().lgPREENREGISTREMENTID) {
            return;
        }
        let venteId = me.getCurrent().lgPREENREGISTREMENTID;
        let url = '../api/v1/vente/terminerprevente/' + venteId;
        const progress = Ext.MessageBox.wait('Veuillez patienter . . .', 'En cours de traitement!');
        Ext.Ajax.request({
            method: 'PUT',
            headers: {'Content-Type': 'application/json'},
            url: url,
            success: function (response, options) {
                progress.hide();
                let result = Ext.JSON.decode(response.responseText, true);
                if (result.success) {
                    me.resetAll();
                    me.getVnoproduitCombo().focus(false, 100, function () {
                    });
                    me.proposerTicketPrevente(venteId, result.ref);
                } else {
                    Ext.MessageBox.show({
                        title: 'Message d\'erreur',
                        width: 550,
                        msg: result.msg,
                        buttons: Ext.MessageBox.OK,
                        icon: Ext.MessageBox.ERROR

                    });
                }

            },
            failure: function (response, options) {
                progress.hide();
                Ext.Msg.alert("Message", 'server-side failure with status code' + response.status);
            }

        });

    },

    // Wrapper: confirmation montant élevé + sécurité anti-scan avant clôture
    /*
     * Verrou de cloture.
     *
     * « Terminer vente » part de deux endroits - le bouton et la touche Entree dans « Montant reçu » - et le voile
     * d'attente n'apparait qu'au tout dernier moment, apres les controles de saisie, la confirmation des montants
     * eleves et le controle de caisse. Pendant tout cet intervalle, rien n'empechait une seconde demande de partir.
     * Deux cloture de la meme vente se croisaient alors cote serveur : l'une encaissait, l'autre butait sur la
     * contrainte d'unicite du mouvement de caisse, et la caissiere voyait une erreur sur une vente pourtant validee.
     *
     * Le verrou est pris juste avant l'envoi et rendu dans les deux issues, succes comme echec.
     */
    clotureEnCours: false,

    /* Une cloture ecrit la vente, le stock, la caisse et le ticket : trois minutes, la ou le defaut d'ExtJS
     * (30 secondes) abandonnait cote poste une cloture que le serveur menait pourtant a son terme. */
    delaiCloture: 180000,

    /*
     * Trace de l'envoi de cloture (support du 09/12, moaye) : identifiant tire a chaque envoi, numero d'envoi pour la
     * vente, et ce qui l'a declenche (evenement du navigateur, chaine d'appels de l'ecran). Le serveur compare deux
     * envois d'une meme vente : meme identifiant = requete renvoyee par le navigateur, sinon second envoi de l'ecran.
     * Rien de nominatif. Le corps de cloture est copie : param (ticket, reprise) reste tel quel.
     */
    corpsCloture: function (param) {
        const me = this;
        const venteId = param && param.venteId;
        me.envoisCloture = me.envoisCloture || {};
        me.envoisCloture[venteId] = (me.envoisCloture[venteId] || 0) + 1;
        me.noterClotureEnSuspens(venteId);
        const evt = window.event;
        let pile = '';
        try {
            pile = String(new Error().stack || '').split('\n').slice(2, 12).map(function (l) {
                const m = /^\s*at\s+([\w$.<>]+)\s/.exec(l);
                return m ? m[1].replace(/^(constructor|Object|Ext\.[\w.]+)\./, '') : null;
            }).filter(function (n) {
                return n;
            }).join(' < ');
        } catch (e) {
            pile = '';
        }
        return Ext.apply(Ext.apply({}, param), {
            essaiCloture: Date.now().toString(36) + '-' + Math.random().toString(36).slice(2, 10),
            envoiCloture: me.envoisCloture[venteId],
            declencheurCloture: (evt && evt.type ? evt.type + (evt.key ? ':' + evt.key : '') : 'sans evenement')
                    + (pile ? ' ; ' + pile : '')
        });
    },

    prendreVerrouCloture: function () {
        const me = this;
        if (me.clotureEnCours) {
            return false;
        }
        me.clotureEnCours = true;
        return true;
    },

    rendreVerrouCloture: function () {
        this.clotureEnCours = false;
    },

    /* Support plaque et moaye du 09/12 : la vente encaissee reste a l'ecran le temps de la question « Imprimer le
     * ticket ? », alors que le verrou de cloture est deja rendu. Sans fenetre d'attente modale (VENTE_EFFET_CHARGEMENT
     * mieux ou simple), le curseur est encore dans « Montant recu » : un Entree de trop (touche tenue, Entree de la
     * douchette) revalidait la vente et une seconde demande de cloture partait. La vente encaissee est notee : toute
     * nouvelle validation de CETTE vente est ignoree jusqu'a la remise a zero de l'ecran (une autre vente a un autre
     * identifiant, elle n'est jamais bloquee). */
    noterVenteEncaissee: function (venteId) {
        this.venteEncaissee = venteId || null;
    },

    venteDejaEncaissee: function (venteId) {
        const courante = this.getCurrent();
        const id = venteId || (courante ? courante.lgPREENREGISTREMENTID : null);
        return !!id && id === this.venteEncaissee;
    },

    /* Un abandon cote poste porte le statut 0 : ne pas le presenter comme une erreur du serveur, et dire quoi faire
     * plutot que d'inviter a revalider une vente peut-etre deja encaissee. */
    messageEchecCloture: function (response) {
        if (!response || response.status === 0 || response.timedout) {
            return 'La réponse du serveur n\'est pas arrivée. <b>Ne revalidez pas cette vente&nbsp;:</b> '
                    + 'vérifiez d\'abord dans les ventes terminées si elle est déjà enregistrée.';
        }
        return 'Erreur du serveur ' + response.status;
    },

    /* ------------------------------------------------------------------
     * Cloture dont la reponse n'est pas revenue
     *
     * Reseau coupe, delai depasse : le poste ne sait pas si la vente est passee. Il DEMANDE au serveur au lieu de
     * renvoyer la caissiere chercher dans les ventes terminees - ce qui la laissait sans ticket et lui avouait un
     * defaut sur une vente pourtant encaissee.
     * ------------------------------------------------------------------ */

    /* Nombre de fois qu'on redemande, et l'attente entre deux. La cloture peut etre ENCORE EN COURS cote serveur au
     * moment ou l'on interroge : conclure « pas enregistree » sur une seule reponse ferait revalider une vente sur le
     * point d'aboutir. On laisse donc plusieurs chances avant de conclure. */
    essaisVerificationCloture: 3,
    attenteVerificationCloture: 2500,

    /**
     * Demande au serveur si la vente est encaissee, puis appelle la suite.
     *
     * @param venteId identifiant de la vente
     * @param essais nombre de tentatives restantes
     * @param suite fonction appelee avec 'cloturee', 'nonCloturee' ou 'inconnue'
     */
    verifierSiVenteCloturee: function (venteId, essais, suite) {
        const me = this;
        if (!venteId) {
            suite('inconnue');
            return;
        }
        Ext.Ajax.request({
            method: 'GET',
            url: '../api/v1/vente/statut/' + encodeURIComponent(venteId),
            timeout: 20000,
            success: function (response) {
                const result = Ext.JSON.decode(response.responseText, true) || {};
                if (result.success && result.cloturee) {
                    suite('cloturee', result);
                    return;
                }
                /* Ni cloturee, ni erreur : elle est peut-etre encore en cours d'enregistrement. On redemande
                 * plutot que de conclure trop vite. */
                if (essais > 1) {
                    Ext.defer(function () {
                        me.verifierSiVenteCloturee(venteId, essais - 1, suite);
                    }, me.attenteVerificationCloture);
                    return;
                }
                suite(result.success ? 'nonCloturee' : 'inconnue', result);
            },
            failure: function () {
                // Le serveur ne repond toujours pas : on retente, puis on renonce a savoir.
                if (essais > 1) {
                    Ext.defer(function () {
                        me.verifierSiVenteCloturee(venteId, essais - 1, suite);
                    }, me.attenteVerificationCloture);
                    return;
                }
                suite('inconnue');
            }
        });
    },

    /**
     * Signale au Centre de Support qu'une reponse de cloture s'est perdue.
     *
     * Ce n'est PAS une double cloture - le serveur, lui, n'a rien vu d'anormal : il a mene une cloture a son terme.
     * Sans cette trace depuis le poste, le cas serait rendu invisible a l'utilisateur ET au support. D'ou son propre
     * libelle : la reponse s'est perdue entre le serveur et le poste.
     */
    signalerReponsePerdue: function (chemin, venteId, issue) {
        try {
            Ext.Ajax.request({
                method: 'POST',
                url: '../api/v1/support/events',
                headers: {'Content-Type': 'application/json'},
                params: Ext.JSON.encode({
                    type: 'APPLICATION',
                    niveau: 'WARN',
                    module: 'VENTE',
                    messageCourt: 'Reponse de cloture non revenue au poste',
                    urlOuEcran: 'POST ' + chemin,
                    stack: 'Le poste n\'a pas recu la reponse de sa cloture et a interroge le serveur.'
                            + ' Issue : ' + issue + '.',
                    payloadJson: Ext.JSON.encode({
                        vente: venteId,
                        issue: issue,
                        explication: 'Le serveur n\'a rien vu d\'anormal : c\'est la reponse qui ne lui est pas'
                                + ' revenue. A surveiller : si le compteur monte, chercher du cote du reseau, du'
                                + ' delai de la cloture, ou de la saturation du poste (fils HTTP, pool de connexions).'
                    })
                }),
                failure: Ext.emptyFn
            });
        } catch (ignore) {
            // Une trace ne doit jamais peser sur une vente.
        }
    },

    /**
     * L'ecran de vente est-il toujours la ?
     *
     * La verification puis la question posee a la caissiere peuvent prendre plusieurs secondes, et sa reponse
     * davantage encore. Pendant ce temps elle peut avoir quitte l'ecran de vente. Reprendre alors la vente, la
     * reinitialiser ou rendre le focus a un champ disparu leverait une erreur JavaScript sur une vente qui, elle,
     * s'est peut-etre parfaitement bien passee.
     */
    ecranDeVenteVivant: function () {
        const ecran = Ext.ComponentQuery.query('doventemanager')[0];
        return !!(ecran && !ecran.isDestroyed && ecran.rendered);
    },

    /* Retour de Codex du 10/12 : l'ecran peut etre ouvert sur une AUTRE vente (ecran quitte puis vente suivante
     * commencee pendant l'attente). Enchainer sur la vente envoyee - question d'impression, remise a zero, reprise -
     * agirait alors sur la vente affichee. On ne poursuit que si c'est bien la vente envoyee qui est a l'ecran. */
    venteEnvoyeeAffichee: function (venteId) {
        const courante = this.getCurrent();
        return this.ecranDeVenteVivant() && !!courante && courante.lgPREENREGISTREMENTID === venteId;
    },

    /**
     * Ce que fait l'ecran quand la reponse d'une cloture n'est pas revenue.
     *
     * L'objectif est que la caissiere ne voie JAMAIS d'anomalie sur une vente qui est passee : elle doit recevoir la
     * meme question qu'a l'ordinaire, « voulez-vous imprimer le ticket ? ».
     */
    apresEchecCloture: function (chemin, venteId, response, apresSucces, reessayer) {
        const me = this;
        // Une vraie erreur du serveur (400, 500...) garde son message : elle porte une cause, elle n'est pas perdue.
        if (response && response.status > 0 && !response.timedout) {
            me.oublierClotureEnSuspens(venteId);
            Ext.Msg.alert('Message', me.messageEchecCloture(response));
            return;
        }
        const attente = Ext.MessageBox.wait('Vérification de la vente . . .', 'Un instant');
        me.verifierSiVenteCloturee(venteId, me.essaisVerificationCloture, function (issue) {
            attente.hide();
            me.signalerReponsePerdue(chemin, venteId, issue);
            if (issue === 'inconnue') {
                /* Support appaul du 11/12 (coupure de courant du 10/12, 3 min) : le serveur ne repond toujours pas.
                 * Renvoyer la caissiere aux ventes terminees, que le serveur coupe ne peut pas afficher, la poussait a
                 * ressaisir la vente : double encaissement si elle etait passee. On attend son retour, puis on
                 * conclut comme d'habitude. */
                me.attendreRetourServeur(venteId, function (issueFinale) {
                    me.conclureReponsePerdue(venteId, issueFinale, response, apresSucces, reessayer);
                });
                return;
            }
            me.conclureReponsePerdue(venteId, issue, response, apresSucces, reessayer);
        });
    },

    /* ------------------------------------------------------------------
     * Cloture en suspens notee sur le poste (support appaul du 11/12)
     *
     * Si le poste est relance (page rechargee, PC redemarre) pendant qu'une cloture attend sa reponse, plus personne
     * ne sait qu'elle etait en suspens. La vente envoyee est notee sur le poste (localStorage) a l'envoi, et effacee
     * des que l'issue est connue. A la reouverture de l'ecran de vente, une trace restante est verifiee aupres du
     * serveur et la caissiere est informee, une seule fois.
     * ------------------------------------------------------------------ */
    cleClotureEnSuspens: 'prestigeClotureEnSuspens',

    noterClotureEnSuspens: function (venteId) {
        if (!venteId) {
            return;
        }
        this.clotureSuivie = venteId;
        try {
            window.localStorage.setItem(this.cleClotureEnSuspens,
                    Ext.JSON.encode({venteId: venteId, depuis: Date.now()}));
        } catch (e) {
            // stockage du poste indisponible : la verification apres reponse perdue reste assuree par l'ecran
        }
    },

    lireClotureEnSuspens: function () {
        try {
            return Ext.JSON.decode(window.localStorage.getItem(this.cleClotureEnSuspens) || 'null', true);
        } catch (e) {
            return null;
        }
    },

    /* N'efface que la trace de CETTE vente : une autre cloture a pu etre notee depuis. */
    oublierClotureEnSuspens: function (venteId) {
        if (this.clotureSuivie === venteId) {
            this.clotureSuivie = null;
        }
        const trace = this.lireClotureEnSuspens();
        if (!trace || (venteId && trace.venteId !== venteId)) {
            return;
        }
        try {
            window.localStorage.removeItem(this.cleClotureEnSuspens);
        } catch (e) {
            // rien a faire
        }
    },

    /* A l'ouverture de l'ecran de vente : une cloture laissee en suspens par une session precedente du poste. */
    verifierClotureEnSuspens: function () {
        const me = this;
        const trace = me.lireClotureEnSuspens();
        // La cloture suivie par CETTE page est encore en cours de traitement : c'est elle qui conclura.
        if (!trace || !trace.venteId || trace.venteId === me.clotureSuivie) {
            return;
        }
        me.verifierSiVenteCloturee(trace.venteId, me.essaisVerificationCloture, function (issue, result) {
            if (issue === 'inconnue') {
                return; // serveur toujours injoignable : la trace reste, on verifiera a la prochaine ouverture
            }
            me.oublierClotureEnSuspens(trace.venteId);
            const ref = result && result.ref ? 'La vente ' + result.ref : 'La vente précédente';
            if (issue === 'cloturee') {
                Ext.Msg.alert('Vente enregistrée', ref + ' a bien été enregistrée (sa validation avait été'
                        + ' interrompue).');
                return;
            }
            Ext.Msg.alert('Vente non enregistrée', ref + ' n\'a pas été enregistrée : aucun encaissement n\'a eu'
                    + ' lieu.<br/>Retrouvez-la dans les ventes en cours ou en attente pour la terminer.');
        });
    },

    /* Intervalle entre deux questions au serveur coupe (support appaul du 11/12). */
    intervalleAttenteServeur: 5000,

    /**
     * Le serveur ne repond plus : la vente reste a l'ecran, une fenetre d'attente dit qu'on attend le serveur et qu'il
     * ne faut pas ressaisir la vente. On redemande regulierement, jusqu'a obtenir une reponse.
     *
     * @param venteId identifiant de la vente envoyee
     * @param suite fonction appelee avec 'cloturee' ou 'nonCloturee' quand le serveur repond enfin
     */
    attendreRetourServeur: function (venteId, suite) {
        const me = this;
        const attente = Ext.MessageBox.wait('Serveur injoignable : la vente sera vérifiée dès son retour.'
                + '<br/><b>Ne ressaisissez pas cette vente.</b>', 'Serveur injoignable');
        const essayer = function () {
            me.verifierSiVenteCloturee(venteId, me.essaisVerificationCloture, function (issue) {
                if (issue === 'inconnue') {
                    Ext.defer(essayer, me.intervalleAttenteServeur);
                    return;
                }
                attente.hide();
                suite(issue);
            });
        };
        Ext.defer(essayer, me.intervalleAttenteServeur);
    },

    /* Issue connue d'une cloture dont la reponse s'est perdue : on enchaine (ticket, reessayer) ou on informe. */
    conclureReponsePerdue: function (venteId, issue, response, apresSucces, reessayer) {
        const me = this;
        if (issue !== 'inconnue') {
            me.oublierClotureEnSuspens(venteId);
        }
        const ecranLa = me.venteEnvoyeeAffichee(venteId);
        if (issue === 'cloturee') {
            me.noterVenteEncaissee(venteId);
            if (!ecranLa) {
                // L'ecran a ete quitte entre-temps, ou montre une autre vente : on ne le reinitialise pas, on
                // informe simplement.
                Ext.Msg.alert('Vente enregistrée', 'La vente précédente a bien été enregistrée.');
                return;
            }
            // La vente EST passee : on enchaine comme apres une cloture ordinaire.
            apresSucces();
            return;
        }
        if (issue === 'nonCloturee') {
            if (!ecranLa) {
                // Sans l'ecran, il n'y a plus de vente a reprendre : proposer de reessayer n'aurait pas de sens.
                Ext.Msg.alert('Vente non enregistrée',
                        'La vente précédente n\'a pas été enregistrée : aucun encaissement n\'a eu lieu.');
                return;
            }
            Ext.MessageBox.show({
                title: 'Vente non enregistrée',
                width: 480,
                msg: 'La vente n\'a pas été enregistrée : aucun encaissement n\'a eu lieu.'
                        + '<br/>Voulez-vous réessayer&nbsp;?',
                buttons: Ext.MessageBox.YESNO,
                icon: Ext.MessageBox.QUESTION,
                fn: function (bouton) {
                    // Le temps de repondre, l'ecran a pu etre quitte : on le verifie de nouveau, pas avant.
                    if (!me.venteEnvoyeeAffichee(venteId)) {
                        return;
                    }
                    if (bouton === 'yes') {
                        reessayer();
                        return;
                    }
                    const champ = me.getMontantRecu();
                    if (champ) {
                        champ.focus(true, 100);
                    }
                }
            });
            return;
        }
        // On n'a pas pu savoir : on reste prudent, c'est le seul cas ou l'ancien message garde son sens.
        Ext.Msg.alert('Message', me.messageEchecCloture(response));
    },

    /* Retour du 05/12 : un Entree de trop (double appui, touche tenue, Entree de la douchette) arrive sur l'ecran deja
     * vide apres la validation : sans vente ouverte, la validation ne fait rien et le curseur retourne dans « Produit »
     * (avant : fenetre « Le net a payer sera recalcule » sur une vente deja close, curseur perdu). */
    sansVenteOuverte: function () {
        const me = this;
        if (me.getCurrent()) {
            return false;
        }
        const produit = me.getVnoproduitCombo ? me.getVnoproduitCombo() : null;
        if (produit && !produit.destroyed) {
            produit.focus(false, 50);
        }
        return true;
    },

    doCloture: function () {
        const me = this;
        me.montantRecuSansAttente(); // gels du 11/12 : montant d'une rafale encore en attente calcule avant tout controle
        if (me.sansVenteOuverte()) {
            return;
        }
        /* vente deja encaissee, encore a l'ecran le temps de la question d'impression : rien a revalider */
        if (me.venteDejaEncaissee()) {
            return;
        }

        const field = me.getMontantRecu ? me.getMontantRecu() : null;
        const raw = field ? String(field.getValue() || '').replace(/\D/g, '') : '';
        const digits = raw.length;

        // Si un "Annuler" de sécurité est actif pour cette valeur => stop (évite boucle)
        if (field && field._blockedSecurityValue && String(field._blockedSecurityValue) === raw) {
            me.focusSelectMontantRecu();
            return;
        }

        // Si invalide (anti-scan) => stop
        if (field && digits > 0 && digits > me.antiBarcodeMaxDigits) {
            field.markInvalid('Quantité trop grande ! (Code barre scanné ?)');
            return;
        }

        // Si 5 digits et pas confirmé => redemander (au cas où l’utilisateur clique sans repasser par le change)
        // (uniquement si la saisie dépasse le montant de la vente)
        const data = me.getNetAmountToPay ? me.getNetAmountToPay() : null;
        const netTopay = data && data.montantNet != null ? parseInt(data.montantNet, 10) : 0;
        const numericValue = parseInt(raw, 10) || 0;
        const exceedsSaleAmount = netTopay > 0 && numericValue > netTopay;

        if (field && me.confirmAtMaxDigits && digits === me.antiBarcodeMaxDigits && exceedsSaleAmount && field._confirmedMaxDigitsValue !== raw) {
            Ext.Msg.show({
                title: 'Confirmation',
                msg: '⚠️ Montant à 5 chiffres détecté (' + raw + ') et supérieur au montant de la vente (' + netTopay + '). Confirmez-vous ?',
                buttons: Ext.Msg.YESNO,
                icon: Ext.Msg.WARNING,
                defaultFocus: 'no',
                buttonText: {yes: 'Confirmer quand même', no: 'Annuler'},
                fn: function (btn) {
                    if (btn === 'yes') {
                        field._confirmedMaxDigitsValue = raw;
                        me.doCloture(); // relance après confirmation
                    } else {
                        field._confirmedMaxDigitsValue = null;
                        me.blockMontantRecuUntilChange(raw, 'Saisie annulée. Corrigez le montant reçu.');
                    }
                    // Dans tous les cas, revenir sur le champ avec le texte sélectionné
                    me.focusSelectMontantRecu();
                }
            });
            me.focusMsgBoxCancelButton();
            return;
        }

        // Montant suspect => confirmation avant de continuer
        let totalSaisie = 0;
        if (field && raw.length > 0) {
            totalSaisie = parseInt(raw, 10) || 0;
        }
        if (me.getExtraModeReglementId && me.getExtraModeReglementId()) {
            const montantExtraField = me.getMontantExtra ? me.getMontantExtra() : null;
            const extraRaw = montantExtraField ? String(montantExtraField.getValue() || '').replace(/\D/g, '') : '';
            const extra = extraRaw.length ? (parseInt(extraRaw, 10) || 0) : 0;
            totalSaisie += extra;
        }

        // Pas de contrôle "montant élevé" pour les règlements mobile money :
        // le montant est renseigné automatiquement (aucune saisie utilisateur).
        const typeRegleCloture = me.getVnotypeReglement ? me.getVnotypeReglement().getValue() : null;
        const isMobileCloture = typeRegleCloture && me.isMobileMode(typeRegleCloture);

        if (!isMobileCloture && totalSaisie >= me.suspectInputThreshold) {
            Ext.Msg.show({
                title: 'Alerte',
                msg: '⚠️ Montant élevé : vous allez encaisser ' + totalSaisie + '. Confirmez-vous ?',
                buttons: Ext.Msg.YESNO,
                icon: Ext.Msg.ERROR,
                defaultFocus: 'no',
                buttonText: {yes: 'Confirmer quand même', no: 'Annuler'},
                fn: function (btn) {
                    if (btn === 'yes') {
                        me.doClotureCore();
                    } else {
                        // Annuler => on ferme uniquement la confirmation : la vente
                        // reste modifiable (montant et mode de règlement inchangés)
                        // et "Terminer vente" reste actif. La confirmation sera
                        // redemandée au prochain essai de finalisation.
                        if (me.getVnobtnCloture) {
                            try {
                                me.getVnobtnCloture().enable();
                            } catch (e) {
                            }
                        }
                        me.focusSelectMontantRecu();
                    }
                }
            });
            me.focusMsgBoxCancelButton();
            return;
        }

        me.doClotureCore();
    },

    doClotureCore: function () {
        const me = this;
        if (me.sansVenteOuverte()) {
            return;
        }

        // ✅ Sécurité finale (au cas où doClotureCore est appelé directement)
        const field = me.getMontantRecu ? me.getMontantRecu() : null;
        const rawTxt = field ? String((field.getRawValue && field.getRawValue()) || field.getValue() || '').replace(/\D/g, '') : '';
        const digits = rawTxt.length;
        const dataNet = me.getNetAmountToPay ? me.getNetAmountToPay() : null;
        const netTopay = dataNet && dataNet.montantNet != null ? parseInt(dataNet.montantNet, 10) : 0;
        const numericValue = parseInt(rawTxt, 10) || 0;
        const monnaieARendre = (netTopay > 0 && numericValue > netTopay) ? (numericValue - netTopay) : 0;

        // Si un "Annuler" de sécurité est actif pour cette valeur => stop (évite boucle)
        if (field && field._blockedSecurityValue && String(field._blockedSecurityValue) === rawTxt) {
            me.focusSelectMontantRecu();
            return;
        }

        if (field && digits > 0 && digits > me.antiBarcodeMaxDigits) {
            field.markInvalid('Quantité trop grande ! (Code barre scanné ?)');
            me.focusSelectMontantRecu();
            return;
        }
        if (field && monnaieARendre > me.maxChangeAllowed && me._changeConfirmedForValue !== rawTxt) {
            Ext.Msg.show({
                title: 'Alerte',
                msg: '⚠️ Monnaie à rendre anormalement élevée : ' + monnaieARendre + ' (seuil ' + me.maxChangeAllowed + ').\\n' +
                        'Montant reçu : ' + rawTxt + ' / Montant vente : ' + netTopay + '.\\n' +
                        'Probable scan ou erreur de saisie. Confirmez-vous ?',
                buttons: Ext.Msg.YESNO,
                icon: Ext.Msg.ERROR,
                defaultFocus: 'no',
                buttonText: {yes: 'Confirmer quand même', no: 'Annuler'},
                fn: function (btn) {
                    if (btn === 'yes') {
                        me._changeConfirmedForValue = rawTxt;
                        me.doClotureCore(); // relance
                    } else {
                        me._changeConfirmedForValue = null;
                        me.blockMontantRecuUntilChange(rawTxt, 'Saisie annulée. Corrigez le montant reçu.');
                    }
                    me.focusSelectMontantRecu();
                }
            });
            me.focusMsgBoxCancelButton();
            return;
        }

        let typeRegle = me.getVnotypeReglement().getValue(),
                typeVenteCombo = me.getTypeVenteCombo().getValue();

        if (me.getMontantRecu().getValue() != null) {
            /* Rapport du 26/10, J24 : la reprise d'une vente (loadVenteData) vide le net sans lever toRecalculate ;
             * la cloture lisait alors un net absent (« data is null »). Net absent = net a recalculer. */
            if (me.getToRecalculate() || !me.getNetAmountToPay()) {
                Ext.MessageBox.show({
                    title: 'Message d\'erreur',
                    width: 550,
                    msg: 'Le net à payer sera recalculer',
                    buttons: Ext.MessageBox.OK,
                    icon: Ext.MessageBox.ERROR,
                    fn: function (buttonId) {
                        if (buttonId === "ok") {
                            if (typeVenteCombo === '1') {
                                me.showNetPaidVno();
                            } else {
                                me.showNetPaidAssurance();
                            }
                        }
                    }
                });

            } else {
                if (me.getCaisse()) {
                    me.finaliserVenteCaisseOuverte(typeVenteCombo, typeRegle);
                } else {
                    /* Caisse fermee : on propose de l'ouvrir sur place, puis on reprend la
                     * finalisation la ou elle s'est arretee — l'utilisateur n'a pas a recliquer
                     * sur « Terminer la vente ». */
                    me.proposerOuvertureCaisse(function (caisseOuverte) {
                        if (caisseOuverte) {
                            me.finaliserVenteCaisseOuverte(typeVenteCombo, typeRegle);
                        }
                    });
                }
            }
        } else {
            Ext.MessageBox.show({
                title: 'Message',
                width: 550,
                msg: 'Veuillez saisir le montant à payer',
                buttons: Ext.MessageBox.OK,
                icon: Ext.MessageBox.WARNING,
                fn: function (buttonId) {
                    if (buttonId === "ok") {
                        me.getMontantRecu().focus(true, 50);
                    }
                }
            });
        }
    },
    onbtncloturerAssurance: function (typeRegleId) {
        const me = this;
        let sansBon = me.getSansBon().getValue(), montantTp = me.getMontantTp().getValue();
        const vente = me.getCurrent();
        const client = me.getClient();
        let clientId = null;
        let commentaire = '';
        if (client) {
            clientId = client.get('lgCLIENTID');
            commentaire = me.getCommentaire().getValue();
        }
        let nom = "", banque = "", lieux = "";
        if (typeRegleId !== '1' && typeRegleId !== '4') {
            if (me.getRefCb()) {
                nom = me.getRefCb().getValue();
                banque = me.getBanque().getValue();
                lieux = me.getLieuxBanque().getValue();
            }
        }
        if (vente) {
            let venteId = vente.lgPREENREGISTREMENTID;
            let url = '../api/v1/vente/cloturer/assurance';
            const data = me.getNetAmountToPay();
            let netTopay = data.montantNet;
            let typeVenteCombo = me.getTypeVenteCombo().getValue(),
                    remiseId = me.getVnoremise().getValue(),
                    natureCombo = me.getNatureCombo().getValue(),
                    userCombo = me.getUserCombo().getValue(),
                    montantRecu = me.getMontantRecu().getValue();
            let montantExtra = 0;
            const montantExtraCmp = me.getMontantExtra();
            if (!montantExtraCmp?.hidden) {
                // Même garde que la clôture comptant : champ du second mode vide -> refus
                // explicite plutôt qu'un montant NaN envoyé « null » au serveur.
                if (me.montantExtraVide(montantExtraCmp)) {
                    me.showMontantExtraRequisMessage();
                    return false;
                }
                montantExtra = parseInt(montantExtraCmp.getValue(), 10) || 0;
            }
            montantRecu = (parseInt(montantRecu, 10) || 0) + montantExtra;

            let medecinId = me.getMedecinId();
            if (typeRegleId === '1' && parseInt(montantRecu) < parseInt(netTopay)) {
                me.handleExtraModePayment(netTopay);
                return false;
            }
            if (typeRegleId === '1' && me.getExtraModeReglementId()
                    && ((parseInt(me.getMontantRecu().getValue(), 10) || 0) <= 0
                            || (montantExtra > 0 && montantExtra >= parseInt(netTopay)))) {
                // Même verrou que la clôture VNO : pas de vente espèces + mobile
                // avec une part espèces nulle (vente 100% mobile déguisée) —
                // montant reçu vide/0, ou part mobile couvrant toute la part client
                me.showMontantRecuRequisMessage();
                return false;
            }
            if (me.isMobileMode(typeRegleId) && me.getExtraModeReglementId()) {
                // Mobile + mobile en assurance (ouvert le 12/12, contre-vérification Codex) : même règle qu'au comptant,
                // deux parts > 0 dont la somme est exactement la part client (pas de monnaie sur du mobile)
                const partPrincipale = parseInt(me.getMontantRecu().getValue(), 10) || 0;
                if (montantExtra === 0 && partPrincipale === parseInt(netTopay, 10)) {
                    me.resetExtraModeCmp();
                } else if (partPrincipale <= 0 || montantExtra <= 0
                        || (partPrincipale + montantExtra) !== parseInt(netTopay, 10)) {
                    Ext.MessageBox.show({
                        title: 'Message d\'erreur',
                        width: 550,
                        msg: 'La somme des deux modes de règlement doit être égale au net à payer de <span style="color: black; font-size: 1rem;font-weight: 900;">' + Ext.util.Format.number(netTopay, '0,000.') + '</span>',
                        buttons: Ext.MessageBox.OK,
                        icon: Ext.MessageBox.ERROR,
                        fn: function (buttonId) {
                            if (buttonId === "ok") {
                                me.getMontantRecu().focus(true, 50);
                            }
                        }
                    });
                    return false;
                }
            }
            let ayantDroit = me.getAyantDroit(), ayantDroitId = null;
            if (ayantDroit) {
                ayantDroitId = ayantDroit.lgAYANTSDROITSID;
            }
            let montantRemis = (montantRecu > netTopay) ? montantRecu - netTopay : 0;
            let totalRecap = data.montant, montantPaye = montantRecu - montantRemis;
            let param = {
                "typeVenteId": typeVenteCombo,
                "ayantDroitId": ayantDroitId,
                "natureVenteId": natureCombo,
                "devis": false,
                "remiseId": remiseId,
                "venteId": venteId,
                "userVendeurId": userCombo,
                "userConseilId": me.conseilChoisi(), // retours du 13/10 (point 11), facultatif
                "montantRecu": montantRecu,
                "montantRemis": montantRemis,
                "montantPaye": montantPaye,
                "totalRecap": totalRecap,
                "typeRegleId": typeRegleId,
                "clientId": clientId,
                "nom": nom,
                "sansBon": sansBon,
                "commentaire": commentaire,
                "banque": banque,
                "lieux": lieux,
                "tierspayants": data.tierspayants,
                "partTP": montantTp,
                "marge": data.marge,
                "medecinId": medecinId,
                "reglements": me.buildModeReglements(typeRegleId, netTopay)
            };
            // lot 3b : ticket monnaie sur la part du client payee en especes seules (le serveur refait les controles)
            if (!me.poserCodesMobile(param)) {
                return false;
            }
            const remisTicket = me.paramTicketMonnaie(param);
            if (remisTicket === false) {
                return false;
            }
            if (remisTicket !== null) {
                montantRemis = remisTicket;
            }
            if (me.venteDejaEncaissee(venteId)) {
                return;
            }
            if (me.bloqueParContreIndication()) {
                return;
            }
            if (!me.prendreVerrouCloture()) {
                return;
            }
            /* Meme raison que sur la cloture au comptant : la suite d'une cloture reussie est nommee une fois,
             * pour que le cas « reponse perdue mais vente retrouvee encaissee » aboutisse au meme ecran. */
            const apresSucces = function () {
                /* plan du 14/12, point 5 : ticket automatique (parametre a 0) sauf pour le carnet, ou la question reste */
                if (!me.questionTicket(typeVenteCombo)) {
                    me.onPrintTicket(param, typeVenteCombo);
                    me.resetAll(montantRemis);
                    if (me.retourApres) {
                        me.retourApresCloture();
                    } else {
                        me.getVnoproduitCombo().focus(false, 100, function () {
                        });
                    }
                    return;
                }
                Ext.MessageBox.show({
                    title: 'Impression du ticket',
                    msg: 'Voulez-vous imprimer le ticket ?',
                    buttons: Ext.MessageBox.YESNO,
                    fn: function (button) {
                        if ('yes' == button) {
                            me.onPrintTicket(param, typeVenteCombo);
                        }
                        me.resetAll(montantRemis);
                        if (me.retourApres) {
                            me.retourApresCloture();
                        } else {
                            me.getVnoproduitCombo().focus(false, 100, function () {
                            });
                        }
                    },
                    icon: Ext.MessageBox.QUESTION
                });
            };
            const progress = me.attenteEcran([me.getVnobtnCloture()]);
            Ext.Ajax.request({
                method: 'POST',
                headers: {'Content-Type': 'application/json'},
                url: url,
                params: Ext.JSON.encode(me.corpsCloture(param)),
                timeout: me.delaiCloture,
                success: function (response, options) {
                    me.rendreVerrouCloture();
                    me.oublierClotureEnSuspens(param.venteId);
                    let result = Ext.JSON.decode(response.responseText, true);
                    progress.hide();
                    if (result.success) {
                        me.noterVenteEncaissee(venteId);
                        if (result.venteLiee) {
                            // cas 1 du 03/11 : deux ventes nées de la même saisie ; bandeau, jamais de fenêtre
                            me.toastVente('Vente terminée et scindée : ' + result.refVente + ' (assurance, part client '
                                    + Ext.util.Format.number(result.partClient || 0, '0,000.') + ' CFA) et '
                                    + result.refVenteLiee + ' (comptant, '
                                    + Ext.util.Format.number(result.montantComptant || 0, '0,000.')
                                    + ' CFA). Tickets : assurance et client combiné.');
                        }
                        apresSucces();
                        me.afficherDernierTicketMonnaie(result.ticketMonnaie);
                    } else {
                        let codeError = result.codeError;
                        //il faut ajouter un medecin à la vente 
                        if (result.ticketMonnaieRefuse && me.ticketMonnaieOuvert()) {
                            me.refusTicketMonnaie(result);
                        } else if (codeError === 'SANS_CHANGEMENT') {
                            me.retourSansChangement(result.msg);
                        } else if (codeError === 'CODE_MOBILE') {
                        /* parametre active pendant que l'ecran etait ouvert */
                        me.codeMobileActif = true;
                        me.majCodesMobile();
                        me.refusCodeMobile(me.codeMobileCmp('codeMobile').isVisible() ? me.codeMobileCmp('codeMobile') : me.codeMobileCmp('codeMobileExtra'));
                    } else if (codeError === 'CONTRE_INDICATION') {
                            me.refusContreIndication(result);
                        } else if (codeError === 1) {
                            me.ouvrirParcoursOrdonnance();
                        } else {
                            Ext.MessageBox.show({
                                title: 'Message d\'erreur',
                                width: 550,
                                msg: result.msg,
                                buttons: Ext.MessageBox.OK,
                                icon: Ext.MessageBox.ERROR,
                                fn: function (buttonId) {
                                    if (buttonId === "ok") {
                                        me.getMontantRecu().focus(true, 100, function () {
                                        });
                                    }
                                }
                            });
                        }

                    }

                },
                failure: function (response, options) {
                    me.rendreVerrouCloture();
                    progress.hide();
                    me.apresEchecCloture('/api/v1/vente/cloturer/assurance', venteId, response, apresSucces,
                            function () {
                                me.onbtncloturerAssurance(typeRegleId);
                            });
                }

            });
        }
    },
    /**
     * Retrouve un champ d'un bloc tiers payant par son type et le prefixe de son itemId
     * (les itemId portent le numero d'ordre du tiers payant : refBon1, compteTp2...).
     *
     * Les blocs etaient lus par POSITION dans la liste des enfants : le moindre composant
     * ajoute ou retire du bloc (ligne encours/plafond du carnet, rappel du plafond vente)
     * decalait les indices et cassait l'ajout de produit et la cloture avec un
     * « cmtp.getValue is not a function ». La recherche par itemId est insensible a la
     * mise en page.
     */
    champDuBlocTp: function (bloc, xtype, prefixe) {
        if (!bloc || !bloc.query) {
            return null;
        }
        const candidats = bloc.query(xtype) || [];
        for (let i = 0; i < candidats.length; i++) {
            if (candidats[i].itemId && candidats[i].itemId.indexOf(prefixe) === 0) {
                return candidats[i];
            }
        }
        return null;
    },
    checkEmptyBonRef: function () {
        const me = this;
        let tpContainerForm = me.getTpContainerForm();
        let items = tpContainerForm.items;
        let result = null;
        Ext.each(items.items, function (item) {
            const numBonField = me.champDuBlocTp(item, 'textfield', 'refBon');
            if (numBonField && numBonField.getValue().trim() === '') {
                result = numBonField;
                return false;
            }
        });
        return result;
    },
    /**
     * Point 4 du 10/12 (defaut suspecte, non reproduit) : le message « Veuillez ajouter un tiers-payant a la vente »
     * vient d'etre decide. Une ligne part au journal du serveur, sans attendre ni rien changer : etat de la reference
     * tpContainerForm, blocs TP du formulaire vise et du formulaire visible, dernier evenement de la grille, effet de
     * chargement. Identifiants techniques et compteurs seulement.
     */
    tracerSansTiersPayant: function () {
        const me = this;
        try {
            const blocs = function (f) {
                let n = 0;
                if (f && !f.isDestroyed && f.items) {
                    f.items.each(function (b) {
                        if (me.champDuBlocTp(b, 'hiddenfield', 'compteTp')) {
                            n++;
                        }
                    });
                }
                return n;
            };
            const ref = me.getTpContainerForm && me.getTpContainerForm();
            const forms = Ext.ComponentQuery.query('doventemanager #contenu #tpContainer [xtype=form]');
            const visible = forms.filter(function (f) {
                return !f.isDestroyed && f.isVisible(true);
            })[0];
            Ext.Ajax.request({
                method: 'POST',
                headers: {'Content-Type': 'application/json'},
                url: '../api/v1/vente/trace-sans-tp',
                params: Ext.JSON.encode({
                    refDetruite: ref ? !!ref.isDestroyed : null, refId: ref ? ref.id : null,
                    refVisible: ref && !ref.isDestroyed ? ref.isVisible(true) : null,
                    visibleId: visible ? visible.id : null, formulaires: forms.length,
                    blocsRef: blocs(ref), blocsVisible: blocs(visible),
                    ecrans: Ext.ComponentQuery.query('doventemanager').length,
                    evenement: me.dernierEvenementGrille || 'aucun',
                    effet: me.effetChargement || 'defaut'
                }),
                failure: Ext.emptyFn
            });
        } catch (ignore) {
            // diagnostic seulement : jamais d'effet sur la vente
        }
    },
    buildAssuranceData: function () {
        let me = this, tpContainerForm = me.getTpContainerForm();
        let items = tpContainerForm.items;
        let tierspayants = [];
        Ext.each(items.items, function (item) {
            const cmtp = me.champDuBlocTp(item, 'hiddenfield', 'compteTp');
            if (!cmtp) {
                // bouton « Ajouter une assurance complémentaire » ou composant etranger au bloc
                return;
            }
            const numBonField = me.champDuBlocTp(item, 'textfield', 'refBon');
            const taux = me.champDuBlocTp(item, 'numberfield', 'tauxValeur');
            const cmu = me.champDuBlocTp(item, 'hiddenfield', 'cmu');
            tierspayants.push(
                    {
                        "compteTp": cmtp.getValue(),
                        "numBon": numBonField ? numBonField.getValue() : '',
                        "taux": parseInt(taux ? taux.getValue() : 0, 10),
                        "cmu": cmu ? cmu.getValue() : 'false'
                    }
            );
        });
        return tierspayants;
    },

    showNetPaidAssurance: function () {
        if (this.quandClientRattache(Ext.bind(this.showNetPaidAssurance, this, arguments))) {
            return;
        }
        const me = this;
        let sansBon = me.getVenteSansBon();
        let result = me.checkEmptyBonRef();
        if (result && !sansBon) {
            Ext.MessageBox.show({
                title: 'Message',
                width: 550,
                msg: "Veuillez renseigner le numéro de bon",
                buttons: Ext.MessageBox.OK,
                icon: Ext.MessageBox.WARNING,
                fn: function (buttonId) {
                    if (buttonId === "ok") {
                        result.focus(true, 50);
                    }
                }
            });

        } else {
            if (result && sansBon && !me.getSansBon().getValue()) {
                Ext.MessageBox.show({
                    title: 'Message d\'erreur',
                    width: 550,
                    msg: "Veuillez cocher la vente sans bon ou renseigner le numéro de bon",
                    buttons: Ext.MessageBox.OK,
                    icon: Ext.MessageBox.WARNING,
                    fn: function (buttonId) {
                        if (buttonId === "ok") {
                            result.focus(true, 50);
                        }
                    }
                });
                return;
            } else {
                let vente = me.getCurrent(), remiseId = me.getVnoremise().getValue();
                if (vente) {
                    let venteId = vente.lgPREENREGISTREMENTID;
                    let tierspayants = me.buildAssuranceData();
                    if (tierspayants.length === 0) {
                        me.tracerSansTiersPayant();
                        Ext.Msg.alert("Message", 'Veuillez ajouter un tiers-payant à la vente');
                        return false;
                    }
                    let data = {
                        "remiseId": remiseId,
                        "venteId": venteId,
                        "tierspayants": tierspayants
                    };
                    const progress = me.attenteEcran([me.getMontantNet()]);
                    Ext.Ajax.request({
                        method: 'POST',
                        headers: {'Content-Type': 'application/json'},
                        url: '../api/v1/vente/net/assurance',
                        params: Ext.JSON.encode(data),
                        success: function (response, options) {
                            progress.hide();
                            const result = Ext.JSON.decode(response.responseText, true);
                            if (result.success) {


                                me.netAmountToPay = result.data;
                                me.toRecalculate = false;
                                let montantNet = me.getNetAmountToPay().montantNet;
                                me.getMontantNet().setValue(me.getNetAmountToPay().montantNet);
                                me.getVnomontantRemise().setValue(me.getNetAmountToPay().remise);
                                me.getMontantTp().setValue(me.getNetAmountToPay().montantTp);
                                me.afficherDetailTp(me.getNetAmountToPay());
                                me.afficherRailComptant(me.getNetAmountToPay());
                                if (montantNet === 0) {
                                    me.getMontantRecu().disable();
                                    me.getVnobtnCloture().enable();
                                    me.getVnobtnCloture().focus();
                                } else {
                                    me.getMontantRecu().enable();
                                    me.handleMontantField(montantNet);
                                    me.getMontantRecu().setReadOnly(false);
                                    me.getMontantRecu().focus(true, 50);
                                }
                                const message = result.msg;
                                const restructuring = result.data.restructuring;
                                if (restructuring === true) {
                                    Ext.MessageBox.show({
                                        // Avertissement, pas une erreur : la vente continue, la
                                        // difference ecretee est a payer en especes ou autrement.
                                        title: 'Avertissement plafond',
                                        width: 500,
                                        msg: message,
                                        buttons: Ext.MessageBox.OK,
                                        icon: Ext.MessageBox.WARNING,
                                        fn: function (buttonId) {
                                            if (buttonId === "ok") {
                                                me.getMontantRecu().focus(true, 50);
                                            }
                                        }
                                    });
                                }
                            } else {
                                /* Calcul refusé (vente disparue ou clôturée entre-temps) : le motif est affiché,
                                 * sinon la caissière voyait le bouton sans effet. */
                                if (result && result.msg) {
                                    Ext.MessageBox.show({
                                        title: 'Net à payer',
                                        width: 550,
                                        msg: result.msg,
                                        buttons: Ext.MessageBox.OK,
                                        icon: Ext.MessageBox.WARNING
                                    });
                                }
                                me.getMontantRecu().focus(true, 50);

                            }

                        },
                        failure: function (response, options) {
                            progress.hide();
                            Ext.Msg.alert('Net à payer',
                                    'Le serveur n\'a pas répondu (erreur ' + response.status + '). Réessayez.');
                        }

                    });
                }
            }

        }
    },
    buildSaleParams: function (record, qte, typeVente) {
        const me = this;
        let params = null;
        let client = me.getClient();
        let clientId = null;
        if (client) {
            clientId = client.get('lgCLIENTID');
        }
        const vente = me.getCurrent();
        let venteId = null;
        if (vente) {
            venteId = vente.lgPREENREGISTREMENTID;
        }
        if (record) {
            let user = me.getUserCombo().getValue(),
                    nature = me.getNatureCombo().getValue()
                    , remiseId = me.getVnoremise().getValue();
            const isPrevente = me.getCategorie() === 'PREVENTE';
            if (typeVente === '1') {
                params = {
                    "typeVenteId": typeVente,
                    "natureVenteId": nature,
                    "produitId": record.get('lgFAMILLEID'),
                    "itemPu": record.get('intPRICE'),
                    "qte": qte,
                    "qteServie": qte,
                    "devis": false,
                    "remiseId": remiseId,
                    "venteId": venteId,
                    "userVendeurId": user,
                    "prevente": isPrevente,
                    /* retours du 10/10 (lecture GS1, mode B) : lot de la boite scannee, sorti a la cloture */
                    "lotScanne": me.prendreLotScanne(record.get('lgFAMILLEID'))
                };
            } else {
                let ayantDroit = me.getAyantDroit(), ayantDroitId = null;
                if (ayantDroit) {
                    ayantDroitId = ayantDroit.lgAYANTSDROITSID;
                }
                let tierspayants = me.buildAssuranceData();
                params = {
                    "typeVenteId": typeVente,
                    "natureVenteId": nature,
                    "produitId": record.get('lgFAMILLEID'),
                    "itemPu": record.get('intPRICE'),
                    "qte": qte,
                    "qteServie": qte,
                    "devis": false,
                    "remiseId": remiseId,
                    "venteId": venteId,
                    "userVendeurId": user,
                    "tierspayants": tierspayants,
                    "clientId": clientId,
                    "ayantDroitId": ayantDroitId,
                    "prevente": isPrevente,
                    /* retours du 10/10 (lecture GS1, mode B) : lot de la boite scannee, sorti a la cloture */
                    "lotScanne": me.prendreLotScanne(record.get('lgFAMILLEID'))
                };
            }

        }
        return params;
    },

    /** Lot scanne en attente d'ajout (mode B), pour ce produit seulement ; remis a vide une fois lu. */
    prendreLotScanne: function (produitId) {
        const l = this.lotScannePourAjout;
        this.lotScannePourAjout = null;
        return l && l.produitId === produitId ? l.lot : null;
    },
    addVenteAssuarnce: function (data, url, field, comboxProduit) {
        const me = this;
        me.netDemandeA = null;
        let client = me.getClient();
        if (!client) {
            Ext.MessageBox.show({
                title: 'Message d\'erreur',
                width: 550,
                msg: "Veuillez ajouter un client à la vente",
                buttons: Ext.MessageBox.OK,
                icon: Ext.MessageBox.ERROR,
                fn: function (buttonId) {
                    if (buttonId === "ok") {
                        me.getClientSearchTextField().focus(true, 50);
                    }
                }
            });
            return false;
        }
        if (me.attendreCreationVente('addVenteAssuarnce', data, url, field, comboxProduit)) {
            return;
        }
        const creation = me.estCreationVente(url, data), entetes = {'Content-Type': 'application/json'};
        if (creation) {
            me.creationVenteEnCours = {data: data};
            entetes['X-Client-Ref'] = me.cleCreationVente(url);
        }
        const ajoutSeul = me.debutAjout(creation, data);
        const progress = me.attenteEcran([field, comboxProduit], [comboxProduit]);
        const texteEnvoye = comboxProduit && comboxProduit.getRawValue ? String(comboxProduit.getRawValue() || '') : '';
        me.selectionnerTexteEnvoye(comboxProduit);
        const produitVide = me.curseurAuProduitPendantAjout(field, comboxProduit, texteEnvoye);
        const envoi = me.envoiVente();
        Ext.Ajax.request({
            method: 'POST',
            headers: entetes,
            url: me.urlAjout(url),
            params: Ext.JSON.encode(data),
            /* frappe lente du 12/12 : la reponse de l'ajout (champs remis a zero, total, grille, net) en une seule mise
               en page ; options est cette configuration, qui porte succesAjout */
            success: function (response, options) {
                return me.enUneMiseEnPage(options.succesAjout, [response, options]);
            },
            succesAjout: function (response, options) {
                progress.hide();
                me.ouvrirFenetreSecondeEntree();
                const result = Ext.JSON.decode(response.responseText, true);
                if (result && result.success && me.reponsePerimee(envoi)) {
                    /* support du 08/12 : ecran quitte avant la reponse ; l'ajout est enregistre, plus rien a afficher */
                    if (creation) {
                        me.apresMiseEnPage(me.finCreationVente, [false]);
                    }
                    if (ajoutSeul) {
                        me.apresMiseEnPage(me.finAjout);
                    }
                    return;
                }
                if (result.success) {
                    me.updateStockField(0);
                    me.getVnoemplacementField().setValue('');
                        me.afficherPeremptionProche(null);
                    me.current = result.data;

                    // ✅ IMPORTANT : après ajout article, forcer recalcul net
                    me.toRecalculate = true;
                    me.netAmountToPay = null;

                    me.getTotalField().setValue(me.getCurrent().intPRICE);
                    field.setValue(1);
                    /* hors « actuel » : un code tape pendant l'attente (pas encore valide) reste dans le champ */
                    const saisieEnCours = me.modeEffet() !== 'actuel' && comboxProduit && comboxProduit.getRawValue
                            && String(comboxProduit.getRawValue() || '') !== '' && String(comboxProduit.getRawValue()) !== texteEnvoye;
                    if (!saisieEnCours) {
                        me.resetProduitCombo(comboxProduit);
                        me.focusProduitApresAjout(comboxProduit);
                    }
                    if (data.kitCode && result.msg) {
                        me.toastVente(result.msg);
                    }
                    me.apresAjout(result);
                } else {
                    if (produitVide) {
                        me.restaurerTexteEnvoye(comboxProduit, texteEnvoye);
                    }
                    Ext.MessageBox.show({
                        title: 'Produit non ajouté',
                        width: 550,
                        msg: me.messageAjoutRefuse(comboxProduit, result.msg, undefined, texteEnvoye),
                        buttons: Ext.MessageBox.OK,
                        icon: Ext.MessageBox.ERROR,
                        fn: function (buttonId) {
                            if (buttonId === "ok") {
                                field.focus(true, 100, function () {
                                });
                            }
                        }
                    });
                }
                if (creation) {
                    me.apresMiseEnPage(me.finCreationVente, [false]);
                }
                if (ajoutSeul) {
                    me.apresMiseEnPage(me.finAjout);
                }

            },
            failure: function (response, options) {
                progress.hide();
                if (produitVide) {
                    me.restaurerTexteEnvoye(comboxProduit, texteEnvoye);
                }
                Ext.Msg.alert('Produit non ajouté', me.messageAjoutRefuse(comboxProduit, null, response.status, texteEnvoye));
                if (creation) {
                    me.finCreationVente(true);
                }
                if (ajoutSeul) {
                    me.finAjout();
                }
            }
        });
    },
    removetierspayant: function (compteClientTpId) {
        const me = this;
        let current = me.getCurrent();
        if (current) {
            const progress = Ext.MessageBox.wait('Veuillez patienter . . .', 'En cours de traitement!');
            Ext.Ajax.request({
                method: 'GET',
                headers: {'Content-Type': 'application/json'},
                url: '../api/v1/vente/removetp/' + compteClientTpId + '/' + current.lgPREENREGISTREMENTID,
                success: function (response, options) {
                    progress.hide();
                    const result = Ext.JSON.decode(response.responseText, true);
                    if (result.success) {
                        // retour Codex du 10/12 : le tiers payant retire ne garde pas sa part dans RÈGLEMENT
                        me.afficherDetailTp(null);
                        me.getVnoproduitCombo().focus(true, 100);
                        if (me.prixRefCaisse) {
                            // cas 2 du 03/11 : un tiers-payant de moins, un groupe P.REF | TAUX de moins
                            me.refresh();
                        }
                    } else {
                        Ext.Msg.alert("Message", 'Le tiers-payant n\'est pas supprimé');
                    }

                },
                failure: function (response, options) {
                    progress.hide();
                    Ext.Msg.alert("Message", 'Un problème avec le serveur');
                }
            });
        }
    },
    addtierspayant: function (compteClientId, taux) {
        const me = this;
        let current = me.getCurrent();
        if (current) {
            const progress = Ext.MessageBox.wait('Veuillez patienter . . .', 'En cours de traitement!');
            let data = {"typeVenteId": compteClientId, "qte": taux};
            Ext.Ajax.request({
                method: 'POST',
                headers: {'Content-Type': 'application/json'},
                url: '../api/v1/vente/addtp/' + current.lgPREENREGISTREMENTID,
                params: Ext.JSON.encode(data),
                success: function (response, options) {
                    progress.hide();
                    const result = Ext.JSON.decode(response.responseText, true);
                    if (!result.success) {
                        Ext.Msg.alert("Message", 'Le tiers-payant n\'a pas été ajouté');
                    } else if (me.prixRefCaisse) {
                        // cas 2 du 03/11 : un tiers-payant de plus sur la vente, un groupe P.REF | TAUX de plus
                        me.refresh();
                    }

                },
                failure: function (response, options) {
                    progress.hide();
                    Ext.Msg.alert("Message", 'Un problème avec le serveur');
                }
            });
        }

    },
    montantRecuFocus: function () {
        const me = this;
        me._montantRecuCle = null; // gels du 11/12 : entree dans le champ, la saisie suivante est toujours calculee

        // Confirmation implicite de la part mobile (flux espèces + mobile,
        // comptant) : entrer dans le montant reçu alors qu'une répartition
        // espèces (> 0) + part mobile (> 0) est affichée vaut acceptation —
        // même effet qu'Entrée dans le champ mobile (verrou + cadenas). Le
        // focus précède toujours la frappe : les espèces tendues (ex. 2 000 F)
        // ne recalculeront plus la part, seule la monnaie bouge. Si aucune
        // espèce n'a été déclarée (part proposée = tout le net), on ne
        // verrouille pas : le complément automatique et le retour en espèces
        // simple gardent leur comportement historique.
        if (!me.extraModeManualAmount && me.getExtraModeReglementId()
                && me.getVnotypeReglement().getValue() === '1') {
            const montantExtraCmp = me.getMontantExtra();
            const partMobile = (montantExtraCmp && montantExtraCmp.isVisible() && !montantExtraCmp.readOnly)
                    ? (parseInt(montantExtraCmp.getValue(), 10) || 0) : 0;
            const especesDeclarees = parseInt(me.getMontantRecu().getValue(), 10) || 0;
            if (partMobile > 0 && especesDeclarees > 0) {
                me.extraModeManualAmount = true;
                me.updateExtraModeLockIndicator(true);
            }
        }

        // ✅ Anti-scan robuste : capte scan/paste/saisie rapide même si "change" ne déclenche pas correctement
        const field = me.getMontantRecu ? me.getMontantRecu() : null;
        if (field && !field._antiScanBound) {
            field._antiScanBound = true;

            const fireCheck = function () {
                try {
                    // on réutilise la logique de change existante (anti-codebarres + confirmations), par le meme
                    // regroupement des frappes que l'evenement change (gels du 11/12)
                    me.montantRecuFrappe(field);
                } catch (e) {
                }
            };

            // listeners Ext + DOM
            Ext.defer(function () {
                try {
                    if (field.inputEl) {
                        field.inputEl.on('input', fireCheck);
                        field.inputEl.on('keyup', fireCheck);
                        field.inputEl.on('paste', fireCheck);
                    }
                } catch (e) {
                }
            }, 50);
        }

        const typeVente = me.getSafeComboValue('getTypeVenteCombo', '1');
        if (me.getToRecalculate()) {
            if (typeVente === '1') {
                me.showNetPaidVno();
            } else {
                me.showNetPaidAssurance();
            }
        }
    },

    buildMedecinGrid: function () {
        const me = this;
        me.getMedecinform().setVisible(false);
        let grid = {
            xtype: 'grid',
            itemId: 'medecinGrid',
            selModel: {
                selType: 'rowmodel',
                mode: 'SINGLE'
            },
            store: Ext.create('Ext.data.Store', {
                autoLoad: false,
                pageSize: null,
                model: 'testextjs.model.caisse.MedecinModel',
                proxy: {
                    type: 'ajax',
                    url: '../api/v1/medecin/medecins',
                    reader: {
                        type: 'json',
                        root: 'data',
                        totalProperty: 'total'
                    }
                }

            }),
            height: 'auto',
            minHeight: 250,
            columns: [
                {
                    text: '#',
                    width: 45,
                    dataIndex: 'id',
                    hidden: true

                },
                {
                    xtype: 'rownumberer',
                    text: 'LG',
                    width: 45,
                    sortable: true
                }, {
                    text: 'Nom',
                    flex: 1,
                    sortable: true,
                    dataIndex: 'nom'
                }, {
                    header: 'Numéro ordre',
                    dataIndex: 'numOrdre',
                    flex: 1

                },
                {
                    header: 'Commentaire',
                    dataIndex: 'commentaire',
                    flex: 1

                },
                {
                    xtype: 'actioncolumn',
                    width: 30,
                    sortable: false,
                    menuDisabled: true,
                    items: [
                        {
                            icon: 'resources/images/icons/add16.gif',
                            tooltip: 'Ajouter',
                            scope: this

                        }]
                }],
            dockedItems: [

                {
                    xtype: 'toolbar',
                    dock: 'top',
                    ui: 'footer',
                    items: [
                        {
                            xtype: 'textfield',
                            itemId: 'queryMedecin',
                            rechercheSansSigne: true, // plan du 11/12, point 4 : ni espace, ni - * + en tete
                            emptyText: 'Taper ici pour rechercher',
                            width: '70%',
                            height: 45,
                            enableKeyEvents: true
                        }, '-', {
                            text: 'rechercher',
                            tooltip: 'rechercher',
                            scope: this,
                            itemId: 'btnRechercheMedecin',
                            iconCls: 'searchicon'

                        },
                        '-', {
                            text: 'Nouveau',
                            scope: this,
                            itemId: 'btnAddNewMedecin',
                            icon: 'resources/images/icons/add16.gif'

                        }
                    ]
                }
            ]


        };
        return grid;
    },
    closeMedecinWindow: function () {
        const me = this;
        me.getMedecin().destroy();

    },
    addMedecinForm: function () {
        const me = this;
        me.getMedecinGrid().setVisible(false);
        me.getMedecinform().setVisible(true);
        me.getNomMedecin().focus(true, 100);
        me.getBtnNewMedecin().enable();
    },
    btnAjouterMedecin: function (grid, rowIndex, colIndex) {
        const me = this;

        const record = grid.getStore().getAt(colIndex);
        me.closeMedecinWindow();
        const progress = Ext.MessageBox.wait('Veuillez patienter . . .', 'En cours de traitement!');
        me.updateVenteMedecin(record.get('id'), progress);
    },
    updateVenteMedecin: function (medecinId, progress) {
        const me = this;
        let venteId = me.getCurrent().lgPREENREGISTREMENTID;
        Ext.Ajax.request({
            method: 'POST',
            headers: {'Content-Type': 'application/json'},
            url: '../api/v1/vente/update/medecin',
            params: Ext.JSON.encode({
                "medecinId": medecinId, "venteId": venteId
            }),
            success: function (response, options) {
                progress.hide();
                const result = Ext.JSON.decode(response.responseText, true);
                if (result.success) {
                    me.medecinId = medecinId;
                    if (!result.clientExist) {
                        Ext.MessageBox.show({
                            title: 'Message ',
                            width: 550,
                            msg: 'Opération effectuée avec succes. Veuillez ajouter le client',
                            buttons: Ext.MessageBox.OK,
                            icon: Ext.MessageBox.INFO,
                            fn: function (buttonId) {
                                if (buttonId === "ok") {
                                    me.openClientLambdaSearchWindow();
                                }
                            }
                        });
                    } else {
                        me.getMontantRecu().focus(true, 50);
                    }

                } else {

                    Ext.MessageBox.show({
                        title: 'Message d\'erreur',
                        width: 550,
                        msg: result.msg,
                        buttons: Ext.MessageBox.OK,
                        icon: Ext.MessageBox.ERROR

                    });
                }

            },
            failure: function (response, options) {
                progress.hide();
                Ext.Msg.alert("Message", 'server-side failure with status code' + response.status);
            }

        });
    },
    onMedecinSpecialKey: function (field, e, options) {
        if (e.getKey() === e.ENTER) {
            const me = this;
            me.registerNewMedecin();
        }

    },

    registerNewMedecin: function () {
        const me = this, form = me.getMedecinform();
        if (form.isValid()) {
            const progress = Ext.MessageBox.wait('Veuillez patienter . . .', 'En cours de traitement!');
            Ext.Ajax.request({
                method: 'PUT',
                headers: {'Content-Type': 'application/json'},
                url: '../api/v1/vente/add/medecin/' + me.getCurrent().lgPREENREGISTREMENTID,
                params: Ext.JSON.encode(form.getValues()),
                success: function (response, options) {
                    progress.hide();
                    const result = Ext.JSON.decode(response.responseText, true);
                    if (result.success) {
                        me.medecinId = result.medecinId;
                        me.closeMedecinWindow();
                        if (!result.clientExist) {
                            Ext.MessageBox.show({
                                title: 'Message ',
                                width: 550,
                                msg: 'Opération effectuée avec succes. Veuillez ajouter le client',
                                buttons: Ext.MessageBox.OK,
                                icon: Ext.MessageBox.INFO,
                                fn: function (buttonId) {
                                    if (buttonId === "ok") {
                                        me.openClientLambdaSearchWindow();
                                    }
                                }
                            });
                        } else {
                            me.getMontantRecu().focus(true, 50);
                        }


                    } else {

                        Ext.MessageBox.show({
                            title: 'Message d\'erreur',
                            width: 550,
                            msg: result.msg,
                            buttons: Ext.MessageBox.OK,
                            icon: Ext.MessageBox.ERROR

                        });
                    }

                },
                failure: function (response, options) {
                    progress.hide();
                    Ext.Msg.alert("Message", 'server-side failure with status code' + response.status);
                }

            });
        }

    },
    /*
     * ====== Parcours client + medecin d'une vente ordonnanciere (retour du 08/09, point 4) ======
     *
     * Ouvert quand la validation reclame un medecin (codeError 1). Un seul ecran, deux volets :
     * le client d'abord, le medecin ensuite. Si la vente a deja un client, on ouvre directement
     * sur le medecin. Chaque choix est enregistre sur la vente aussitot, par les memes services
     * que les fenetres historiques - qui restent en place pour les autres parcours.
     */
    ouvrirParcoursOrdonnance: function () {
        const me = this;
        /*
         * Retours du 10/10 : vente assurance ou carnet sans client, le parcours proposait un client COMPTANT (sans
         * compte tiers payant), rattache a une vente a credit. On renvoie a la recherche du client assure.
         */
        const typeVente = me.getSafeComboValue('getTypeVenteCombo', '1');
        if ((typeVente === '2' || typeVente === '3') && !me.getClient()) {
            Ext.MessageBox.show({
                title: 'Vente ordonnancière', width: 520, icon: Ext.MessageBox.WARNING, buttons: Ext.MessageBox.OK,
                msg: 'Cette vente à crédit n\'a pas de client : recherchez le client assuré (nom puis Entrée), puis terminez la vente.',
                fn: function () {
                    me.getClientSearchTextField().focus(true, 50);
                }
            });
            return;
        }
        const existant = me.getParcoursOrdonnance && me.getParcoursOrdonnance();
        if (existant) {
            existant.close();
        }
        const fenetre = Ext.create('testextjs.view.vente.user.OrdonnanceParcours');
        fenetre.show();
        fenetre.medecinStore.load({params: {query: ''}});
        if (me.getClient()) {
            fenetre.clientAcquis();
            fenetre.allerAuVolet(1);
        } else {
            fenetre.allerAuVolet(0);
        }
    },

    parcoursRechercheClient: function (champ, e) {
        const me = this;
        const fenetre = me.getParcoursOrdonnance();
        if (!fenetre) {
            return;
        }
        const saisie = (fenetre.down('#rechercheClient').getValue() || '').trim();
        const entree = e && e.getKey && e.getKey() === e.ENTER;
        const bouton = !e || !e.getKey;
        if (!(entree || bouton) && saisie.length < 2) {
            return;
        }
        if (!me._rechercheClientParcoursDifferee) {
            me._rechercheClientParcoursDifferee = Ext.Function.createBuffered(function () {
                const f = me.getParcoursOrdonnance();
                if (f) {
                    f.clientStore.load({params: {query: (f.down('#rechercheClient').getValue() || '').trim()}});
                }
            }, 300, me);
        }
        me._rechercheClientParcoursDifferee();
    },

    /* Le client est rattache a la vente aussitot, puis l'on passe au medecin. */
    parcoursClientChoisi: function (record) {
        const me = this;
        const fenetre = me.getParcoursOrdonnance();
        if (!record || !fenetre) {
            return;
        }
        me._pendingModeNeedsClient = false;
        me.client = record;
        if (me.getInfosClientStandard()) {
            me.getInfosClientStandard().show();
        }
        me.updateClientLambdInfos();
        const progress = me.attenteEcran([]);
        me.updateVenteClient(record.get('lgCLIENTID'), progress);
        fenetre.clientAcquis();
        fenetre.allerAuVolet(1);
    },

    parcoursEnregistrerClient: function () {
        const me = this;
        const fenetre = me.getParcoursOrdonnance();
        const formulaire = fenetre && fenetre.down('#formulaireClient');
        if (!formulaire || !formulaire.isValid()) {
            return;
        }
        const progress = Ext.MessageBox.wait('Veuillez patienter . . .', 'En cours de traitement!');
        Ext.Ajax.request({
            method: 'POST',
            headers: {'Content-Type': 'application/json'},
            url: '../api/v1/client/add/lambda',
            params: Ext.JSON.encode(formulaire.getValues()),
            success: function (response) {
                progress.hide();
                const result = Ext.JSON.decode(response.responseText, true) || {};
                if (result.success) {
                    fenetre.basculerFormulaire('client', false);
                    me.parcoursClientChoisi(new testextjs.model.caisse.ClientLambda(result.data));
                } else {
                    Ext.MessageBox.alert('Message', result.msg || 'La création du client a échoué');
                }
            },
            failure: function (response) {
                progress.hide();
                Ext.Msg.alert('Message', 'Erreur de serveur (' + response.status + ')');
            }
        });
    },

    parcoursRechercheMedecin: function (champ, e) {
        const me = this;
        const fenetre = me.getParcoursOrdonnance();
        if (!fenetre) {
            return;
        }
        const saisie = (fenetre.down('#rechercheMedecin').getValue() || '').trim();
        const entree = e && e.getKey && e.getKey() === e.ENTER;
        const bouton = !e || !e.getKey;
        if (!(entree || bouton) && saisie.length !== 0 && saisie.length < 2) {
            return;
        }
        if (!me._rechercheMedecinParcoursDifferee) {
            me._rechercheMedecinParcoursDifferee = Ext.Function.createBuffered(function () {
                const f = me.getParcoursOrdonnance();
                if (f) {
                    f.medecinStore.load({params: {query: (f.down('#rechercheMedecin').getValue() || '').trim()}});
                }
            }, 300, me);
        }
        me._rechercheMedecinParcoursDifferee();
    },

    /* Le medecin est rattache a la vente : le parcours est termine, l'ecran se ferme. */
    parcoursMedecinChoisi: function (record) {
        const me = this;
        const fenetre = me.getParcoursOrdonnance();
        if (!record || !fenetre) {
            return;
        }
        fenetre.close();
        const progress = Ext.MessageBox.wait('Veuillez patienter . . .', 'En cours de traitement!');
        me.updateVenteMedecin(record.get('id'), progress);
    },

    parcoursEnregistrerMedecin: function () {
        const me = this;
        const fenetre = me.getParcoursOrdonnance();
        const formulaire = fenetre && fenetre.down('#formulaireMedecin');
        if (!formulaire || !formulaire.isValid() || !me.getCurrent()) {
            return;
        }
        const progress = Ext.MessageBox.wait('Veuillez patienter . . .', 'En cours de traitement!');
        Ext.Ajax.request({
            method: 'PUT',
            headers: {'Content-Type': 'application/json'},
            url: '../api/v1/vente/add/medecin/' + me.getCurrent().lgPREENREGISTREMENTID,
            params: Ext.JSON.encode(formulaire.getValues()),
            success: function (response) {
                progress.hide();
                const result = Ext.JSON.decode(response.responseText, true) || {};
                if (result.success) {
                    me.medecinId = result.medecinId;
                    fenetre.close();
                    me.getMontantRecu().focus(true, 50);
                } else {
                    Ext.MessageBox.alert('Message', result.msg || 'La création du médecin a échoué');
                }
            },
            failure: function (response) {
                progress.hide();
                Ext.Msg.alert('Message', 'Erreur de serveur (' + response.status + ')');
            }
        });
    },

    showMedicinWindow: function () {
        const me = this;
        const win = Ext.create('testextjs.view.vente.user.Medecin');
        win.add(me.buildMedecinGrid());
        win.show();
        /* Retour du 08/09 : la fenetre s'ouvre sur TOUS les medecins, et le champ de recherche
           a le focus des l'affichage - on tape, la liste se trie. */
        me.getMedecinGrid().getStore().load({params: {query: ''}});
        const champ = me.getQueryMedecin();
        if (champ) {
            champ.focus(false, 150);
        }
    },

    queryMedecin: function () {
        const me = this, query = (me.getQueryMedecin().getValue() || '').trim();
        // Champ vide : la liste complete, comme a l'ouverture.
        me.getMedecinGrid().getStore().load({
            params: {
                query: query
            }
        });
    },
    onMedecinKey: function (field, e, options) {
        const me = this;
        if (e.getKey() === e.ENTER) {
            me.queryMedecin();
            return;
        }
        /* Recherche automatique a partir de deux caracteres, sans attendre ENTREE ni le bouton.
           Temporisee : une requete par frappe encombrerait le serveur pour rien. Le champ vide
           ramene la liste complete. */
        const saisie = (field.getValue() || '').trim();
        if (saisie.length >= 2 || saisie.length === 0) {
            if (!me._rechercheMedecinDifferee) {
                me._rechercheMedecinDifferee = Ext.Function.createBuffered(me.queryMedecin, 300, me);
            }
            me._rechercheMedecinDifferee();
        }
    },
    /*
     * Libere le verrou de rappel de la vente courante (lot 3). Appele a la
     * remise en attente et au retour a la liste ; sans effet si la vente n'est
     * pas verrouillee par ce poste (le serveur ne libere que son detenteur).
     */
    libererRappelVente: function () {
        const me = this, vente = me.getCurrent();
        if (!vente || !vente.lgPREENREGISTREMENTID) {
            return;
        }
        Ext.Ajax.request({
            method: 'PUT',
            url: '../api/v1/vente/rappel/liberer/' + vente.lgPREENREGISTREMENTID
        });
    },
    putToStandBy: function () {
        const me = this, vente = me.current;
        /* cahier du 24/11, point 2 : la mise en attente est decidee par le serveur (droit, etat) et journalisee */
        if (window.PrestigeSaisieVente && vente && vente.lgPREENREGISTREMENTID && me.getCategorie() !== 'PREVENTE') {
            window.PrestigeSaisieVente.attente(vente.lgPREENREGISTREMENTID, function () {
                me.mettreEnAttenteApresServeur();
            }, function (msg) {
                window.PrestigeSaisieVente.bandeau(msg);
            });
            return;
        }
        me.mettreEnAttenteApresServeur();
    },
    mettreEnAttenteApresServeur: function () {
        const me = this;
        me.rememberPreventeMode();
        me.saveModeReglementAttente();
        me.libererRappelVente();
        me.resetAll();
        /* retour du 25/11, point 4 : la vente remise en attente revient dans le nombre du bouton */
        me.majNombreAttente();
        me.getVnoproduitCombo().focus(false, 100, function () {
        });
    },
    /*
     * Persiste cote serveur le mode de reglement au moment de la mise en attente
     * (colonne str_TYPE_REGLEMENT_ATTENTE de t_preenregistrement) afin que le
     * rappel restaure le mode a l'identique (ex: Differe), quel que soit le poste.
     */
    saveModeReglementAttente: function () {
        const me = this, vente = me.getCurrent();
        if (!vente || !vente.lgPREENREGISTREMENTID) {
            return;
        }
        const mode = me.getVnotypeReglement().getValue();
        if (!mode) {
            return;
        }
        Ext.Ajax.request({
            method: 'PUT',
            url: '../api/v1/ventestats/attente/mode-reglement/' + vente.lgPREENREGISTREMENTID + '/' + mode
        });
    },
    /*
     * Le mode de règlement d'une vente mise en attente n'est stocké en base
     * qu'à la clôture (vente_reglement) : on le mémorise donc côté poste
     * (localStorage) pour le restaurer au rappel. Taille bornée à 30 entrées,
     * espèces (défaut) non mémorisé.
     */
    rememberPreventeMode: function () {
        const me = this, vente = me.getCurrent();
        if (!vente) {
            return;
        }
        const mode = me.getVnotypeReglement().getValue();
        if (!mode || mode === '1') {
            return;
        }
        try {
            const map = Ext.JSON.decode(window.localStorage.getItem('prestigeModesAttente') || '{}', true) || {};
            map[vente.lgPREENREGISTREMENTID] = mode;
            const keys = Object.keys(map);
            while (keys.length > 30) {
                delete map[keys.shift()];
            }
            window.localStorage.setItem('prestigeModesAttente', Ext.JSON.encode(map));
        } catch (e) {
        }
    },
    getRememberedPreventeMode: function (venteId) {
        try {
            const map = Ext.JSON.decode(window.localStorage.getItem('prestigeModesAttente') || '{}', true) || {};
            return map[venteId] || null;
        } catch (e) {
            return null;
        }
    },
    oncheckUg: function () {
        const me = this;
        Ext.Ajax.request({
            method: 'GET',
            url: '../api/v1/common/checkug',
            success: function (response, options) {
                const result = Ext.JSON.decode(response.responseText, true);
                if (result.success) {
                    me.checkUg = result.data;
                }
            }

        });
    },

    /**
     * Retours du 10/10 (Q6) : lecture des etiquettes GS1 (QR / DataMatrix) au scan, si KEY_VENTE_LECTURE_GS1 = 1.
     * Valeur relue a chaque ouverture de la vente (sans cache) ; 0 ou absente : rien ne change.
     */
    /* ------------------------------------------------------------------------------------------------------
     * Cas 2 du 03/11/2026 : prix et taux de reference par tiers-payant saisis dans la grille (KEY_PRIX_REF_CAISSE).
     * Parametre a 0 : aucune colonne creee, aucun appel ; la grille et ses evenements sont ceux d'aujourd'hui.
     * ------------------------------------------------------------------------------------------------------ */

    /**
     * Valeurs relues a chaque ouverture de l'ecran de vente, sans cache. KEY_PRIX_REF_BASE_PAR_TP (lot Q2.5) ne sert
     * qu'au rappel sous la grille : a 1, chaque tiers-payant est calcule sur son propre prix de reference et le rappel
     * de la regle du minimum disparait ; le montant pris en charge affiche est toujours celui calcule par le serveur.
     */
    checkParamPrixRefCaisse: function () {
        const me = this;
        me.prixRefCaisse = false;
        me.prixRefBaseParTp = false;
        // retour du 10/11 : prise en charge totale d'une ligne ; a 0, aucune question n'est jamais posee
        me.priseEnChargeTotale = false;
        me.annulerQuestionPremier(true);
        Ext.Ajax.request({
            method: 'GET', url: '../api/v1/app-params/value/KEY_PRISE_EN_CHARGE_TOTALE',
            success: function (response) {
                const r = Ext.JSON.decode(response.responseText, true) || {};
                me.priseEnChargeTotale = r.success === true && String(r.data).trim() === '1';
            }
        });
        Ext.Ajax.request({
            method: 'GET', url: '../api/v1/app-params/value/KEY_PRIX_REF_BASE_PAR_TP',
            success: function (response) {
                const r = Ext.JSON.decode(response.responseText, true) || {};
                me.prixRefBaseParTp = r.success === true && String(r.data).trim() === '1';
                if (me.prixRefCaisse) {
                    me.rafraichirColonnesReferenceTp();
                }
            }
        });
        Ext.Ajax.request({
            method: 'GET', url: '../api/v1/app-params/value/KEY_PRIX_REF_CAISSE',
            success: function (response) {
                const r = Ext.JSON.decode(response.responseText, true) || {};
                me.prixRefCaisse = r.success === true && String(r.data).trim() === '1';
                if (me.prixRefCaisse) {
                    me.rafraichirColonnesReferenceTp();
                }
            }
        });
    },

    /** La vue de vente (panneau ventevno) qui porte la grille, si elle est a l'ecran. */
    vueVenteReferenceTp: function () {
        const grid = this.getVnogrid && this.getVnogrid();
        return grid && !grid.destroyed ? grid.up('ventevno') : null;
    },

    /**
     * Construit ou retire les groupes de colonnes selon l'etat courant : parametre actif, vente assurance (type 2),
     * lignes chargees portant leurs references. Idempotent, appele a chaque changement de lignes ou de type.
     */
    rafraichirColonnesReferenceTp: function () {
        const me = this, vue = me.vueVenteReferenceTp();
        if (!vue) {
            return;
        }
        if (!me.prixRefCaisse) {
            vue.retirerColonnesReferenceTp();
            return;
        }
        const typeVente = me.getSafeComboValue('getTypeVenteCombo', '1');
        const grid = me.getVnogrid();
        let tiersPayants = null;
        if (typeVente === '2' && grid && grid.getStore().getCount() > 0) {
            const refs = grid.getStore().getAt(0).get('referencesTp');
            if (Ext.isArray(refs) && refs.length) {
                tiersPayants = refs.map(function (r) {
                    return {tpId: r.tpId, libelle: r.libelle};
                });
            }
        }
        if (tiersPayants) {
            vue.construireColonnesReferenceTp(tiersPayants);
            vue.afficherRappelReferenceTp(true, !me.prixRefBaseParTp);
        } else {
            me.annulerQuestionPremier(true);
            vue.retirerColonnesReferenceTp();
        }
    },

    /** Avant l'edition d'une cellule P.REF | TAUX : valeur courante dans l'editeur ; refus hors vente assurance. */
    onVenteGridBeforeEdit: function (editor, e) {
        const me = this;
        const ref = e.column && e.column.referenceTp;
        if (!ref) {
            // demande du 07/11, promotion « par palier de » : la cellule montre les boites payees (sans les offertes,
            // que le serveur ajoute) ; onGridEdit envoie la valeur tapee
            if (e.field === 'intQUANTITY' && e.record.get('promotionPalier')) {
                e.value = (parseInt(e.record.get('intQUANTITY'), 10) || 0) - (parseInt(e.record.get('unitesOffertes'), 10) || 0);
            }
            return true;
        }
        const vue = me.vueVenteReferenceTp();
        if (!me.prixRefCaisse || !vue || me.getSafeComboValue('getTypeVenteCombo', '1') !== '2') {
            return false;
        }
        me.annulerQuestionPremier(true);
        const courante = vue.referenceTpDeLaLigne(e.record, ref.tpId);
        if (!courante) {
            return false;
        }
        vue.afficherMessageReferenceTp(null);
        e.value = ref.champ === 'taux' ? courante.taux : courante.valeur;
        return true;
    },

    /** Point d'entree unique de validateedit : colonnes de reference d'abord, sinon le controle des quantites. */
    onVenteGridValidateEdit: function (editor, e) {
        if (e.column && e.column.referenceTp) {
            // toujours faux : la grille ne doit jamais ecrire la valeur dans l'enregistrement ni lever « edit »
            // (donc jamais update/item/vno) ; c'est l'appel PUT qui fait foi, puis le rechargement des lignes
            this.validerSaisieReferenceTp(editor, e);
            return false;
        }
        if (this.scanDansCellule(editor, e)) {
            return false;
        }
        if (!this.controlerPrixEntier(editor, e)) {
            return false;
        }
        return this.controlerQuantiteEntiere(editor, e);
    },

    /**
     * Rapport d'exploitation du 13/11, point 9 : un code-barres lu pendant que la cellule du prix (ou de la quantite)
     * etait en saisie partait comme prix ; le serveur refusait (« itemPu : un nombre entier est attendu ») et l'article
     * n'etait pas ajoute ; dans la quantite, un CIP7 devenait la quantite (8 005 480 boites, total negatif). Une valeur
     * de 7 chiffres ou plus (un CIP7, un EAN : jamais une quantite ni un prix unitaire d'officine) dans le prix ou la
     * quantite est un code-barres : la cellule garde sa valeur, rien n'est envoye pour la ligne, et le code est lu comme
     * un scan (l'article est ajoute). Avis discret, sans fenetre.
     */
    longueurCodeBarres: 7,
    scanDansCellule: function (editor, e) {
        if (e.field !== 'intPRICEUNITAIR' && e.field !== 'intQUANTITY' && e.field !== 'intQUANTITYSERVED') {
            return false;
        }
        const champ = e.column && e.column.getEditor ? e.column.getEditor(e.record) : null;
        const brut = String(champ && champ.getRawValue ? champ.getRawValue() : e.value).replace(/\s/g, '');
        if (!/^\d+$/.test(brut) || brut.length < this.longueurCodeBarres) {
            return false;
        }
        const libelle = e.field === 'intPRICEUNITAIR' ? 'du prix' : 'de la quantité';
        if (window.PrestigeToast) {
            PrestigeToast.afficher('Code-barres lu dans la cellule ' + libelle + ' : l\'article est ajouté comme un scan ; '
                    + 'la ligne ' + (e.rowIdx + 1) + ' n\'a pas changé.', {titre: 'Code-barres', niveau: 'info', duree: 6000});
        }
        const me = this;
        setTimeout(function () {
            me.checkDouchette(me.getVnoproduitCombo(), true, brut);
        }, 0);
        return true;
    },

    /**
     * Validation locale des bornes (entier, prix de 5 au prix de vente, taux de 5 a 100) : refus = cellule rouge,
     * message sous la grille, ancienne valeur gardee, AUCUN appel serveur. Validation par Entree seulement : un clic
     * ailleurs abandonne la saisie en silence. Valeur inchangee : rien n'est ecrit.
     */
    validerSaisieReferenceTp: function (editor, e) {
        const me = this, vue = me.vueVenteReferenceTp(), ref = e.column.referenceTp;
        if (!vue) {
            return;
        }
        const champ = e.column.getEditor ? e.column.getEditor(e.record) : null;
        const parEntree = champ && champ.valideParEntree;
        if (champ) {
            champ.valideParEntree = false;
        }
        if (!parEntree) {
            return;
        }
        const courante = vue.referenceTpDeLaLigne(e.record, ref.tpId);
        if (!courante) {
            return;
        }
        const brut = String(champ && champ.getRawValue ? champ.getRawValue() : e.value).trim();
        const ligne = (e.rowIdx + 1) + ', ' + ref.libelle;
        const refuser = function (motif) {
            vue.marquerCelluleReferenceTp(e.record, e.column);
            vue.afficherMessageReferenceTp('Ligne ' + ligne + ' : ' + motif + ' Valeur rétablie, rien n\'a été enregistré.', true);
        };
        if (brut === '' || !/^\d+$/.test(brut)) {
            refuser(ref.champ === 'taux' ? 'le taux doit être un nombre entier.' : 'le prix de référence doit être un nombre entier.');
            return;
        }
        const saisie = parseInt(brut, 10);
        const prixVente = parseInt(e.record.get('intPRICEUNITAIR'), 10) || 0;
        let valeur = courante.valeur, taux = courante.taux;
        if (ref.champ === 'taux') {
            taux = saisie;
            if (taux < 5 || taux > 100) {
                refuser('le taux (' + taux + ') doit être compris entre 5 et 100.');
                return;
            }
        } else {
            valeur = saisie;
            if (valeur < 5) {
                refuser('le prix de référence (' + valeur + ') doit être d\'au moins 5.');
                return;
            }
            if (prixVente > 0 && valeur > prixVente) {
                refuser('le prix de référence (' + Ext.util.Format.number(valeur, '0,000.') + ') dépasse le prix de vente ('
                        + Ext.util.Format.number(prixVente, '0,000.') + ').');
                return;
            }
        }
        // la cellule complementaire garde sa valeur par defaut (prix de vente ou taux du client) si elle n'a pas
        // encore ete saisie : les deux bornes s'appliquent aussi a elle
        if (valeur < 5 || (prixVente > 0 && valeur > prixVente)) {
            refuser('le prix de référence (' + Ext.util.Format.number(valeur, '0,000.') + ') doit être compris entre 5 et le prix de vente.');
            return;
        }
        if (taux < 5 || taux > 100) {
            refuser('le taux (' + taux + ') doit être compris entre 5 et 100.');
            return;
        }
        // retour du 10/11 : un taux mis a 100 % pose la question « passe en premier et paiera 100 % de cette ligne »
        // (parametre KEY_PRISE_EN_CHARGE_TOTALE a 1). Entree confirme, Echap annule la saisie : rien n'est ecrit ici.
        if (ref.champ === 'taux' && taux === 100 && me.priseEnChargeTotale && !courante.premier) {
            me.demanderPriseEnChargeTotale(e.record, e.column, ref, ligne);
            return;
        }
        // Entree sur une valeur inchangee : rien n'est ecrit (une valeur par defaut reste une valeur par defaut tant
        // qu'elle n'est pas modifiee ; une reference de la fiche reste telle quelle)
        if (valeur === courante.valeur && taux === courante.taux) {
            return;
        }
        me.enregistrerReferenceTp(e.record, ref, valeur, taux, ligne);
    },

    /**
     * Retour du 10/11/2026 : question posee sous la grille, sans fenetre. Une seule assurance peut passer en premier
     * sur une ligne : si une autre l'est deja, la saisie est refusee. La reponse se donne au clavier : Entree
     * confirme, Echap annule ; toute autre touche ou un clic annule aussi (la question ne reste jamais en attente
     * pendant qu'on saisit autre chose).
     */
    demanderPriseEnChargeTotale: function (record, colonne, ref, ligne) {
        const me = this, vue = me.vueVenteReferenceTp();
        if (!vue) {
            return;
        }
        me.annulerQuestionPremier(true);
        const autres = (record.get('referencesTp') || []).filter(function (r) {
            return r && r.premier && r.tpId !== ref.tpId;
        });
        if (autres.length) {
            vue.marquerCelluleReferenceTp(record, colonne);
            vue.afficherMessageReferenceTp('Ligne ' + ligne + ' : ' + autres[0].libelle + ' passe déjà en premier sur cette ligne, '
                    + 'une seule assurance par ligne. Valeur rétablie, rien n\'a été enregistré.', true);
            return;
        }
        const saisie = vue.referenceTpDeLaLigne(record, ref.tpId) || {};
        const plusBas = saisie.valeur > 0 && saisie.valeur < (parseInt(record.get('intPRICEUNITAIR'), 10) || 0);
        vue.afficherMessageReferenceTp(ref.libelle + ' passe en premier et paiera 100 % de ' + (plusBas ? 'son prix de référence. ' : 'cette ligne. ')
                + 'Entrée pour confirmer, Échap pour annuler.', 'question');
        const question = {record: record, ref: ref, ligne: ligne, plusBas: plusBas};
        question.touche = function (ev) {
            if (me.questionPremier !== question) {
                return;
            }
            const t = ev.key;
            if (t === 'Shift' || t === 'Control' || t === 'Alt' || t === 'Meta' || t === 'CapsLock') {
                return;
            }
            if (t === 'Enter' && ev.repeat) {
                // touche restee enfoncee depuis la validation de la cellule : ce n'est pas une reponse
                ev.preventDefault();
                ev.stopPropagation();
                return;
            }
            const vueQuestion = me.vueVenteReferenceTp();
            if (!vueQuestion || !vueQuestion.questionReferenceTpAffichee()) {
                // question cachee ou remplacee par un autre message : elle est abandonnee, le message reste
                me.annulerQuestionPremier(true, true);
                return;
            }
            if (t === 'Enter') {
                ev.preventDefault();
                ev.stopPropagation();
                if (vueQuestion.montrerMessageReferenceTp(vueQuestion.down('#messageReferenceTp'))) {
                    // question sortie de l'ecran par le defilement : elle est ramenee, l'Entree suivante repond
                    return;
                }
                me.annulerQuestionPremier(true);
                me.confirmerPriseEnChargeTotale(question);
            } else if (t === 'Escape') {
                ev.preventDefault();
                ev.stopPropagation();
                me.annulerQuestionPremier(false);
            } else {
                // une autre touche : la question est abandonnee, la touche suit son chemin
                me.annulerQuestionPremier(false);
            }
        };
        question.clic = function () {
            if (me.questionPremier === question) {
                me.annulerQuestionPremier(false);
            }
        };
        me.questionPremier = question;
        me.annoncerParts(question);
        // apres la touche Entree qui a valide la cellule : l'ecoute ne commence qu'a la touche suivante
        Ext.defer(function () {
            if (me.questionPremier === question) {
                document.addEventListener('keydown', question.touche, true);
                document.addEventListener('mousedown', question.clic, true);
            }
        }, 80);
    },

    /**
     * Demande du 22/12 : la question des 100 % annonce les montants (lecture seule, moteur du net). Sans reponse du
     * serveur, elle reste telle quelle.
     */
    annoncerParts: function (question) {
        const me = this, vente = me.getCurrent();
        if (!vente) {
            return;
        }
        Ext.Ajax.request({
            method: 'POST',
            headers: {'Content-Type': 'application/json'},
            url: '../api/v1/prix-reference/vente/' + vente.lgPREENREGISTREMENTID + '/ligne/'
                    + question.record.get('lgPREENREGISTREMENTDETAILID') + '/parts',
            params: Ext.JSON.encode({
                tiersPayantId: question.ref.tpId, remiseId: me.getVnoremise().getValue(), tierspayants: me.buildAssuranceData()
            }),
            success: function (response) {
                const vue = me.vueVenteReferenceTp(), r = Ext.JSON.decode(response.responseText, true) || {};
                if (!vue || me.questionPremier !== question || !r.success || (me.getCurrent() || {}).lgPREENREGISTREMENTID !== vente.lgPREENREGISTREMENTID) {
                    return;
                }
                if (!vue.questionReferenceTpAffichee()) {
                    // question cachee entre-temps : elle est abandonnee, les montants ne la font pas revenir
                    me.annulerQuestionPremier(true, true);
                    return;
                }
                const nombre = function (n) { return Ext.util.Format.number(n, '0,000.'); };
                const la = (r.parts || []).filter(function (p) { return p.tiersPayantId === question.ref.tpId; })[0];
                if (!la) {
                    return;
                }
                const partAvant = function (p) {
                    return (r.avant || []).filter(function (a) { return a.tiersPayantId === p.tiersPayantId; })[0];
                };
                const plafond = function (p) { return p.plafonne && p.part > 0 ? ', avant son plafond' : ''; };
                /* son prix de reference peut etre plus bas que le prix de vente : elle ne paie alors pas toute la ligne */
                const toute = la.part >= (parseInt(question.record.get('intPRICE'), 10) || 0);
                let texte = question.ref.libelle + ' passe en premier et paiera 100 % de ' + (toute ? 'cette ligne' : 'son prix de référence')
                        + ', soit ' + nombre(la.part) + (partAvant(la) ? ' (' + nombre(partAvant(la).part) + ' avant' + plafond(la) + ')' : '') + '. ';
                r.parts.forEach(function (p) {
                    const avant = partAvant(p);
                    if (p === la || !avant || avant.part === p.part) {
                        return;
                    }
                    const autre = (question.record.get('referencesTp') || []).filter(function (x) { return x.tpId === p.tiersPayantId; })[0];
                    texte += (autre ? autre.libelle : 'L\'autre assurance') + (p.part > 0 ? ' paiera ' + nombre(p.part) : ' ne paiera plus rien')
                            + ' (' + nombre(avant.part) + ' avant' + plafond(p) + '). ';
                });
                vue.afficherMessageReferenceTp(texte + 'Entrée pour confirmer, Échap pour annuler.', 'question');
            }
        });
    },

    /**
     * Demande du 22/12 : la part de l'assurance saisie est limitee a ce que les autres laissent de la ligne. Rend le
     * texte a afficher, ou null si elle paie ce qui est demande. Montants du moteur, rien n'est calcule ici.
     */
    texteDepasseReste: function (parts, ref, taux, ligne) {
        const la = (parts || []).filter(function (p) { return p.tiersPayantId === ref.tpId; })[0];
        if (!la || la.demande <= la.part) {
            return null;
        }
        const nombre = function (n) { return Ext.util.Format.number(n, '0,000.'); };
        return 'Ligne ' + ligne + ' : ' + taux + ' % demandé, soit ' + nombre(la.demande) + ', mais il '
                + (la.part > 0 ? 'ne reste que ' + nombre(la.part) + ' à payer sur cette ligne. ' + ref.libelle + ' paiera ' + nombre(la.part)
                        + (la.plafonne ? ' (avant son plafond)' : '') + '.'
                        : 'ne reste rien à payer sur cette ligne. ' + ref.libelle + ' ne paiera rien.')
                + ' Taux gardé pour cette vente, puis sur la fiche article à la validation.';
    },

    /** Retire la question en attente ; silencieux = sans message « saisie annulee » ; garderMessage = rien n'est efface. */
    annulerQuestionPremier: function (silencieux, garderMessage) {
        const me = this, question = me.questionPremier;
        if (!question) {
            return;
        }
        me.questionPremier = null;
        document.removeEventListener('keydown', question.touche, true);
        document.removeEventListener('mousedown', question.clic, true);
        const vue = me.vueVenteReferenceTp();
        if (vue && !garderMessage) {
            if (silencieux) {
                vue.afficherMessageReferenceTp(null);
            } else {
                vue.afficherMessageReferenceTp('Ligne ' + question.ligne + ' : saisie annulée, le taux n\'a pas changé.', false);
            }
        }
    },

    /** PUT v1/prix-reference/vente/{venteId}/ligne/{detailId}/premier, puis net recalcule et lignes rechargees. */
    confirmerPriseEnChargeTotale: function (question) {
        const me = this, vue = me.vueVenteReferenceTp(), vente = me.getCurrent();
        if (!vue || !vente) {
            return;
        }
        const ligne = question.ligne, ref = question.ref;
        Ext.Ajax.request({
            method: 'PUT',
            headers: {'Content-Type': 'application/json'},
            url: '../api/v1/prix-reference/vente/' + vente.lgPREENREGISTREMENTID + '/ligne/'
                    + question.record.get('lgPREENREGISTREMENTDETAILID') + '/premier',
            params: Ext.JSON.encode({
                tiersPayantId: ref.tpId, remiseId: me.getVnoremise().getValue(), tierspayants: me.buildAssuranceData()
            }),
            success: function (response) {
                const result = Ext.JSON.decode(response.responseText, true) || {};
                if (!result.success) {
                    me.annulerQuestionPremier(true);
                    vue.afficherMessageReferenceTp('Ligne ' + ligne + ' : ' + (result.msg || 'demande refusée.'), true);
                    me.refresh();
                    return;
                }
                /* une question posee entre-temps sur une autre ligne reste affichee */
                if (!me.questionPremier) {
                    vue.afficherMessageReferenceTp('Ligne ' + ligne + ' : ' + ref.libelle + ' passe en premier et paie 100 % de '
                            + (question.plusBas ? 'son prix de référence, ' : 'cette ligne, ') + 'pour cette vente seulement — net recalculé.', false);
                }
                if (result.net && result.net.success && result.net.data) {
                    me.appliquerNetReferenceTp(result.net.data);
                } else {
                    me.toRecalculate = true;
                    me.autoComputeNetAssurance();
                }
                me.refresh();
            },
            failure: function (response) {
                const result = Ext.JSON.decode(response.responseText, true) || {};
                me.annulerQuestionPremier(true);
                vue.afficherMessageReferenceTp('Ligne ' + ligne + ' : ' + (result.msg || ('demande refusée (' + response.status + ').')), true);
                me.refresh();
            }
        });
    },

    /** PUT v1/prix-reference/vente/{venteId}/ligne/{detailId}, puis net recalcule et lignes rechargees. */
    enregistrerReferenceTp: function (record, ref, valeur, taux, ligne) {
        const me = this, vue = me.vueVenteReferenceTp(), vente = me.getCurrent();
        if (!vue || !vente) {
            return;
        }
        const produit = record.get('strNAME');
        Ext.Ajax.request({
            method: 'PUT',
            headers: {'Content-Type': 'application/json'},
            url: '../api/v1/prix-reference/vente/' + vente.lgPREENREGISTREMENTID + '/ligne/'
                    + record.get('lgPREENREGISTREMENTDETAILID'),
            params: Ext.JSON.encode({
                tiersPayantId: ref.tpId, valeur: valeur, taux: taux,
                remiseId: me.getVnoremise().getValue(), tierspayants: me.buildAssuranceData()
            }),
            success: function (response) {
                const result = Ext.JSON.decode(response.responseText, true) || {};
                if (!result.success) {
                    /* le refus remplace une question posee entre-temps : elle est retiree, Entree ne la confirme plus */
                    me.annulerQuestionPremier(true);
                    vue.afficherMessageReferenceTp('Ligne ' + ligne + ' : ' + (result.msg || 'saisie refusée.'), true);
                    me.refresh();
                    return;
                }
                // plan du 06/11, point 5.1 : la saisie reste sur la vente, la fiche n'est ecrite qu'a la cloture
                const depasse = me.texteDepasseReste(result.parts, ref, taux, ligne);
                /* une question posee entre-temps reste affichee : tant qu'elle attend, Entree la confirme */
                if (!me.questionPremier) {
                    vue.afficherMessageReferenceTp(depasse || 'Ligne ' + ligne + ' : prix de référence ' + Ext.util.Format.number(valeur, '0,000.')
                        + ' et taux ' + taux + ' % retenus pour cette vente (' + produit + ') ; ils iront sur la fiche article à la validation — net recalculé.', depasse ? 'attention' : false);
                }
                if (result.net && result.net.success && result.net.data) {
                    me.appliquerNetReferenceTp(result.net.data);
                } else {
                    me.toRecalculate = true;
                    me.autoComputeNetAssurance();
                }
                // les lignes rechargees portent la reference enregistree (violet) ; le rechargement rend le focus
                // au champ produit
                me.refresh();
            },
            failure: function (response) {
                const result = Ext.JSON.decode(response.responseText, true) || {};
                me.annulerQuestionPremier(true);
                vue.afficherMessageReferenceTp('Ligne ' + ligne + ' : ' + (result.msg || ('saisie refusée (' + response.status + ').')), true);
                me.refresh();
            }
        });
    },

    /** Meme application du net que autoComputeNetAssurance (montant net, remise, part tiers-payant). */
    appliquerNetReferenceTp: function (net) {
        const me = this;
        me.netAmountToPay = net;
        me.toRecalculate = false;
        const montantNet = net.montantNet;
        me.getMontantNet().setValue(montantNet);
        me.getVnomontantRemise().setValue(net.remise);
        me.getMontantTp().setValue(net.montantTp);
        me.afficherDetailTp(net);
        /* 22/12 : « DONT COMPTANT » et « DONT PART CLIENT » gardaient les montants d'avant la saisie */
        me.afficherRailComptant(net);
        me.handleMontantField(montantNet);
    },

    /**
     * Demande du 10/12 (point 5) : sous « PART ASSURANCE », la part de chaque tiers payant avec son taux, telles que
     * le calcul du net les a rendues (net.tierspayants : compteTp, taux, tpnet). Aucun calcul : les montants sont
     * repris tels quels ; seul le nom vient du bloc TP affiche (meme compte). Masque hors vente assurance, ou sans
     * net (net null).
     */
    afficherDetailTp: function (net) {
        const me = this;
        const cible = Ext.ComponentQuery.query('doventemanager #contenu #detailTp')[0];
        if (!cible) {
            return;
        }
        const tps = net && Ext.isArray(net.tierspayants) ? net.tierspayants : [];
        const typeVente = me.getTypeVenteCombo && me.getTypeVenteCombo() ? me.getTypeVenteCombo().getValue() : null;
        if (!tps.length || typeVente !== '2') {
            cible.update('');
            cible.hide();
            return;
        }
        const noms = {};
        const formulaire = me.getTpContainerForm && me.getTpContainerForm();
        if (formulaire && formulaire.items) {
            formulaire.items.each(function (bloc) {
                const compte = me.champDuBlocTp(bloc, 'hiddenfield', 'compteTp');
                const libelle = compte ? (bloc.query('displayfield') || []).filter(function (d) {
                    return /^TP\d/.test(d.fieldLabel || '');
                })[0] : null;
                if (compte && libelle) {
                    noms[compte.getValue()] = libelle.getValue();
                }
            });
        }
        const lignes = tps.map(function (tp) {
            const nom = noms[tp.compteTp] || 'Tiers payant';
            return '<div class="vente-detail-tp-ligne" data-compte="' + Ext.String.htmlEncode(tp.compteTp || '') + '">'
                    + '<span class="vente-detail-tp-nom">' + Ext.String.htmlEncode(nom) + ' ' + (tp.taux || 0) + '&nbsp;%</span>'
                    + '<span class="vente-detail-tp-val">' + Ext.util.Format.number(tp.tpnet || 0, '0,000.') + '</span></div>';
        });
        cible.update(lignes.join(''));
        cible.show();
    },

    checkParamLectureGs1: function () {
        const me = this;
        me.lectureGs1 = false;
        Ext.Ajax.request({
            method: 'GET', url: '../api/v1/app-params/value/KEY_VENTE_LECTURE_GS1',
            success: function (response) {
                const r = Ext.JSON.decode(response.responseText, true) || {};
                me.lectureGs1 = r.success === true && String(r.data).trim() === '1';
            }
        });
    },

    /**
     * Retours du 11/10 : etiquettes etendues d'Etiquettage Pro (DataMatrix+ et QR+) reservees a la commande, a la
     * reception et a l'inventaire : jamais a la vente. Reconnues par leur marqueur (EP1| pour le QR+, champ 91 EPLUS1
     * pour le DataMatrix+), sous toutes les formes que transmettent les douchettes.
     */
    estEtiquetteEtendue: function (brut) {
        const v = String(brut || '').trim().replace(/^\](d2|Q3|Q1|C1|e0)/, '');
        return /^EP1\|/i.test(v) || /(\u001d|<GS>|\^\]|~1|\|)91EPLUS1/.test(v) || /\(91\)EPLUS1/.test(v) || /^91EPLUS1/.test(v);
    },

    refuserEtiquetteEtendue: function (combo) {
        if (combo.collapse) {
            combo.collapse();
        }
        if (combo.clearValue) {
            combo.clearValue();
        } else {
            combo.setRawValue('');
        }
        Ext.MessageBox.alert('Étiquette étendue', 'Cette étiquette (DataMatrix+ ou QR+) est réservée à la commande, à la'
                + ' réception et à l\'inventaire : elle ne passe pas à la vente.<br>Scannez le code de la boîte ou l\'étiquette'
                + ' standard du produit.', function () {
                    combo.focus(true, 100);
                });
    },

    /** Saisie qui ressemble a une etiquette GS1 : prefixe de lecteur 2D, forme entre parentheses, ou (01) + (17/10/240). */
    ressembleGs1: function (brut) {
        const v = String(brut || '').trim();
        return /^\](d2|Q3|C1)/.test(v) || /^\((01|17|10|240)\)/.test(v) || /^01\d{14}(17|10|240)/.test(v) || /^17\d{6}(10|240)/.test(v)
                || /^10[^\u001d|<]+(\u001d|<GS>|\|)240/.test(v);
    },

    /**
     * CIP contenu dans une etiquette GS1 (champ 240), a defaut l'EAN tire du GTIN (01) ; null si aucun. Lecture locale, sans
     * appel au serveur : prefixes de lecteur 2D, forme entre parentheses, separateurs GS (caractere 29, « <GS> », « ^] »,
     * « ~1 », « | »).
     */
    codeDeGs1: function (brut) {
        let v = String(brut || '').trim().replace(/^\](d2|Q3|C1)/, '');
        let cip = null, gtin = null;
        if (/^\(/.test(v)) {
            const re = /\((\d{2,4})\)([^(]*)/g;
            let m;
            while ((m = re.exec(v)) !== null) {
                if (m[1] === '240') {
                    cip = m[2].replace(/<GS>|[\u001d|]/g, '').trim();
                } else if (m[1] === '01') {
                    gtin = m[2].replace(/<GS>|[\u001d|]/g, '').trim();
                }
            }
        } else {
            v = v.replace(/<GS>|\^\]|~1|\|/g, '\u001d');
            let i = 0;
            while (i < v.length) {
                if (v.charAt(i) === '\u001d') {
                    i++;
                    continue;
                }
                const ai3 = v.substr(i, 3), ai2 = v.substr(i, 2);
                if (ai2 === '01' || ai2 === '17') {
                    const n = ai2 === '01' ? 14 : 6;
                    if (ai2 === '01') {
                        gtin = v.substr(i + 2, n);
                    }
                    i += 2 + n;
                } else if (ai2 === '10' || ai3 === '240') {
                    const debut = i + (ai2 === '10' ? 2 : 3);
                    let fin = v.indexOf('\u001d', debut);
                    fin = fin < 0 ? v.length : fin;
                    if (ai3 === '240' && ai2 !== '10') {
                        cip = v.substring(debut, fin);
                    }
                    i = fin;
                } else {
                    break;
                }
            }
        }
        if (cip && /^[0-9A-Za-z]{1,30}$/.test(cip)) {
            return cip;
        }
        if (gtin && /^\d{14}$/.test(gtin)) {
            return gtin.charAt(0) === '0' ? gtin.substr(1) : gtin;
        }
        /* retour du 24/10 : separateur GS perdu par la douchette, « 17 date 10 lot 240 CIP » colle : le CIP (7 ou 13
           chiffres) est la fin du code apres le dernier « 240 » du lot */
        const colle = /^17\d{6}10(\d*?)240(\d{13}|\d{7})$/.exec(v);
        if (colle && colle[1].length > 0) {
            return colle[2];
        }
        return null;
    },

    /* ------------------------------------------------------------------------------------------------------
     * Cas 1 du 03/11/2026 : ligne au comptant dans une vente assurance (KEY_LIGNE_COMPTANT_VO). Paramètre à 0 :
     * aucune colonne créée, aucun appel, rail inchangé ; la grille et ses événements sont ceux d'aujourd'hui.
     * ------------------------------------------------------------------------------------------------------ */

    /** Valeur relue à chaque ouverture de l'écran de vente, sans cache. */
    checkParamLigneComptant: function () {
        const me = this;
        me.ligneComptantVo = false;
        Ext.Ajax.request({
            method: 'GET', url: '../api/v1/app-params/value/KEY_LIGNE_COMPTANT_VO',
            success: function (response) {
                const r = Ext.JSON.decode(response.responseText, true) || {};
                me.ligneComptantVo = r.success === true && String(r.data).trim() === '1';
                me.rafraichirColonneComptant();
            }
        });
    },

    /** La vue de vente (panneau ventevno) qui porte la grille, si elle est à l'écran. */
    vueVenteComptant: function () {
        const grid = this.getVnogrid && this.getVnogrid();
        return grid && !grid.destroyed ? grid.up('ventevno') : null;
    },

    /**
     * Crée, montre ou cache la colonne « C » selon le paramètre et le type de vente (visible en assurance seulement,
     * Q1.7). Idempotent, appelé à chaque changement de type.
     */
    rafraichirColonneComptant: function (typeVente) {
        const me = this, vue = me.vueVenteComptant();
        if (!vue) {
            return;
        }
        if (!me.ligneComptantVo) {
            vue.retirerColonneComptant();
            return;
        }
        const type = typeVente || me.getSafeComboValue('getTypeVenteCombo', '1');
        vue.construireColonneComptant(type === '2');
    },

    /** Rail : « DONT COMPTANT » et « DONT PART CLIENT », en assurance avec le paramètre seulement. */
    afficherRailComptant: function (net) {
        const me = this;
        const comptant = me.getMontantComptant && me.getMontantComptant();
        const partClient = me.getMontantPartClient && me.getMontantPartClient();
        if (!comptant || !partClient) {
            return;
        }
        const visible = !!me.ligneComptantVo && me.getSafeComboValue('getTypeVenteCombo', '1') === '2';
        comptant.setValue(net ? (net.montantComptant || 0) : 0);
        partClient.setValue(net ? (net.montantPartClient || 0) : 0);
        comptant.setVisible(visible);
        partClient.setVisible(visible);
    },

    masquerRailComptant: function () {
        const me = this;
        const comptant = me.getMontantComptant && me.getMontantComptant();
        const partClient = me.getMontantPartClient && me.getMontantPartClient();
        if (comptant) {
            comptant.setValue(0);
            comptant.hide();
        }
        if (partClient) {
            partClient.setValue(0);
            partClient.hide();
        }
    },

    /** L'enregistrement d'une ligne de la grille de vente, par son rang (ExtJS 4) ou tel que fourni. */
    enregistrementComptant: function (rowIdx, record) {
        if (record && record.get) {
            return record;
        }
        const grid = this.getVnogrid && this.getVnogrid();
        return grid ? grid.getStore().getAt(rowIdx) : null;
    },

    /** Avant le cochage : vente assurance ouverte, paramètre actif ; promotion refusée (Q1.2), visible sans fenêtre. */
    onLigneComptantBeforeCheck: function (colonne, rowIdx, checked, recordDonne) {
        const me = this;
        // ExtJS 4 : l'evenement ne porte pas l'enregistrement, il est relu dans le magasin de la grille
        const record = me.enregistrementComptant(rowIdx, recordDonne);
        if (!me.ligneComptantVo || !me.getCurrent() || me.getSafeComboValue('getTypeVenteCombo', '1') !== '2') {
            return false;
        }
        if (checked && record && record.get('promotion')) {
            me.toastVente('Ligne en promotion : une ligne au comptant d\'une vente assurance ne porte pas de promotion.');
            return false;
        }
        /* demande du 15/11 : jamais toute la vente au comptant (le serveur refuse aussi) */
        if (checked && record) {
            const grid = me.getVnogrid && me.getVnogrid();
            const store = grid ? grid.getStore() : null;
            const lignes = store ? store.getRange() : [];
            /* retour du 12/12 : la grille est paginee (10 lignes) ; la page affichee n'est pas toute la vente */
            const total = Math.max(store ? (store.getTotalCount() || 0) : 0, lignes.length);
            if (total <= 1) {
                me.toastVente('Vente d\'un seul produit : elle ne se coche pas au comptant. Passez la vente au comptant.');
                return false;
            }
            if (total > lignes.length) {
                // les autres pages ne sont pas chargees : le serveur juge sur toutes les lignes (meme message)
                return true;
            }
            const resteAssurance = lignes.some(function (r) {
                return r !== record && !r.get('comptant');
            });
            if (!resteAssurance) {
                me.toastVente('Toutes les lignes seraient au comptant : passez la vente au comptant, ou laissez au moins une ligne à l\'assurance.');
                return false;
            }
        }
        return true;
    },

    /** PUT item/{id}/comptant puis net/assurance ; refus du serveur : la coche revient, message sans fenêtre. */
    onLigneComptantCheck: function (colonne, rowIdx, checked, recordDonne) {
        const me = this;
        const record = me.enregistrementComptant(rowIdx, recordDonne);
        if (!record) {
            return;
        }
        const revenir = function (msg) {
            record.set('comptant', !checked);
            record.commit();
            me.toastVente(msg || 'Cochage refusé');
        };
        Ext.Ajax.request({
            method: 'PUT',
            headers: {'Content-Type': 'application/json'},
            url: '../api/v1/vente/item/' + record.get('lgPREENREGISTREMENTDETAILID') + '/comptant',
            params: Ext.JSON.encode({comptant: !!checked}),
            success: function (response) {
                const result = Ext.JSON.decode(response.responseText, true) || {};
                if (!result.success) {
                    revenir(result.msg);
                    return;
                }
                record.commit();
                me.toRecalculate = true;
                me.autoComputeNetAssurance();
                me.getVnoproduitCombo().focus(true, 100);
            },
            failure: function (response) {
                const result = Ext.JSON.decode(response.responseText, true) || {};
                revenir(result.msg || ('Cochage refusé (' + response.status + ')'));
            }
        });
    },

    /** Petite alerte flottante qui disparait seule (ne prend pas le focus : la saisie continue). */
    toastVente: function (texte) {
        const el = document.createElement('div');
        el.className = 'vente-toast';
        el.setAttribute('role', 'status');
        el.textContent = texte;
        el.style.cssText = 'position:fixed;right:24px;bottom:24px;z-index:99999;padding:10px 16px;border-radius:6px;'
                + 'background:#0D47A1;color:#fff;font-weight:bold;box-shadow:0 2px 8px rgba(0,0,0,.3);pointer-events:none;'
                + 'transition:opacity .4s;opacity:1;';
        document.body.appendChild(el);
        setTimeout(function () {
            el.style.opacity = '0';
            setTimeout(function () {
                if (el.parentNode) {
                    el.parentNode.removeChild(el);
                }
            }, 450);
        }, 4000);
    },

    /**
     * Scan GS1 : produit trouve -> ajoute (qte 1) ; lot perime -> refuse. Le lot de la boite est compare au lot que
     * Prestige sort (le plus proche) : conforme en vert, different en rouge (avertissement, la vente continue).
     */
    lireGs1: function (combo) {
        const me = this, brut = combo.getRawValue();
        Ext.Ajax.request({
            method: 'GET', url: '../api/v1/vente/gs1', params: {code: brut},
            success: function (response) {
                /* journal appaul du 29/11 (A29-1) : ecran ferme avant la reponse */
                if (!combo || combo.isDestroyed) {
                    return;
                }
                const r = Ext.JSON.decode(response.responseText, true) || {};
                const champ = me.getPeremptionProcheField();
                const enc = Ext.String.htmlEncode;
                const info = (r.lot ? 'lot ' + enc(r.lot) : '') + (r.peremption ? (r.lot ? ' - ' : '') + 'pér. ' + enc(r.peremption) : '');
                /* retours du 14/10 : la liste des produits ne reste pas ouverte par-dessus la boite ; le detail part en
                   notification a droite (texte brut) ; le champ ne garde pas un refus apres « OK » */
                const brut = (h) => Ext.util.Format.htmlDecode(String(h || '').replace(/<br\s*\/?>/gi, ' ').replace(/<[^>]+>/g, ''));
                const notifier = (h, niveau) => {
                    if (window.PrestigeToast) {
                        PrestigeToast.afficher(brut(h).replace(/^[\u26D4\u26A0\u2714]\s*/, ''), {niveau: niveau, titre: 'Étiquette GS1'});
                    }
                };
                /* la recherche lancee par la frappe du scan peut revenir apres la boite et rouvrir la liste */
                if (!combo.gardeBoiteGs1) {
                    combo.gardeBoiteGs1 = true;
                    combo.on('expand', function (c) {
                        if (me.boiteGs1Ouverte) {
                            c.collapse();
                        }
                    });
                }
                const apresRefus = function () {
                    me.boiteGs1Ouverte = false;
                    if (champ && me.getPeremptionProcheField()) {
                        champ.setValue('');
                    }
                    me.infoGs1Garde = null;
                    combo.clearValue();
                    combo.focus(true, 100);
                };
                if (combo.collapse) {
                    combo.collapse();
                }
                if (!r.success) {
                    Ext.MessageBox.alert('Étiquette GS1', enc(r.msg || 'Étiquette illisible.'), function () {
                        combo.focus(true, 100);
                    });
                    return;
                }
                if (r.perime) {
                    if (champ) {
                        champ.setValue('<span class="peremption-clignote" style="color:#d40000;font-weight:bold">PÉRIMÉ : ' + info + '</span>');
                    }
                    notifier('Lot périmé : ' + info + '. Produit non ajouté.', 'erreur');
                    me.boiteGs1Ouverte = true;
                    Ext.MessageBox.alert('Étiquette GS1', 'Ce lot est périmé (' + info + ') : il n\'est pas ajouté à la vente.', apresRefus);
                    return;
                }
                const produit = r.data;
                /* retours du 10/10 : controle de la boite prise en rayon contre le lot que Prestige sort ; que faire si
                   le lot differe : parametre KEY_VENTE_CONTROLE_LOT_GS1 (A avertir, B sortir le lot scanne, C bloquer) */
                const mode = r.modeControle === 'B' || r.modeControle === 'C' ? r.modeControle : 'A';
                const prevu = (r.lotPrevu ? 'lot ' + enc(r.lotPrevu) : '') + (r.peremptionPrevue ? (r.lotPrevu ? ' - ' : '') + 'pér. ' + enc(r.peremptionPrevue) : '');
                if (r.controle === 'DIFFERENT' && mode === 'C') {
                    me.dernierControleGs1 = 'BLOQUE';
                    me.lotScannePourAjout = null;
                    if (champ) {
                        champ.setValue('<span class="gs1-controle gs1-bloque" style="color:#c62828;font-weight:bold;">\u26D4 Boîte refusée : '
                                + info + ' ; prenez la boîte du ' + prevu + '</span>');
                    }
                    notifier('Boîte refusée : ' + info + '. Prenez la boîte du ' + prevu + ' et scannez-la.', 'erreur');
                    me.boiteGs1Ouverte = true;
                    Ext.MessageBox.alert('Étiquette GS1', 'Ce n\'est pas la boîte à sortir : ' + info + '.<br>Prenez la boîte du <b>' + prevu
                            + '</b> et scannez-la. Le produit n\'est pas ajouté.', apresRefus);
                    return;
                }
                me.updateStockField(produit.intNUMBERAVAILABLE);
                me.getVnoemplacementField().setValue(produit.strLIBELLEE);
                me.lotScannePourAjout = mode === 'B' && r.lotEnStock && r.lot ? {lot: r.lot, produitId: produit.lgFAMILLEID} : null;
                let html = info ? '<span style="color:#0D47A1;font-weight:bold;">' + info + '</span>' : '';
                if (r.controle === 'CONFORME') {
                    html = '<span class="gs1-controle gs1-conforme" style="color:#1b7f3b;font-weight:bold;">\u2714 Lot conforme : ' + info + '</span>';
                } else if (r.controle === 'DIFFERENT' && mode === 'B') {
                    html = '<span class="gs1-controle gs1-different peremption-clignote" style="color:#c62828;font-weight:bold;">\u26A0 Lot différent : boîte scannée '
                            + info + (r.lotEnStock ? ' ; la vente sortira ce lot (au lieu du ' + prevu + ')'
                                    : ', inconnu du stock ; Prestige sortira le ' + prevu) + '</span>';
                } else if (r.controle === 'DIFFERENT') {
                    html = '<span class="gs1-controle gs1-different peremption-clignote" style="color:#c62828;font-weight:bold;">\u26A0 Lot différent : boîte scannée '
                            + info + ' ; Prestige sort ' + prevu + '</span>';
                }
                me.dernierControleGs1 = r.controle || null;
                /* retours du 25/10 : produit ajoute, le champ peremption est vide aussitot (il gardait le lot 15 a
                   30 s) ; le controle du lot reste dans la notification a droite */
                me.infoGs1Garde = null;
                me.peremptionDemandee = null;
                if (champ) {
                    champ.setValue('');
                }
                me.addProduitFromScan(Ext.create('testextjs.model.caisse.Produit', produit), 1);
                if (html) {
                    notifier(html, r.controle === 'CONFORME' ? 'ok' : (r.controle === 'DIFFERENT' ? 'alerte' : 'info'));
                }
            },
            failure: function () {
                Ext.MessageBox.alert('Étiquette GS1', 'Le serveur n\'a pas répondu.');
            }
        });
    },

    /**
     * Plan du 14/12, point 5 : faut-il poser la question « Voulez-vous imprimer le ticket ? » a la cloture ?
     * KEY_IMPRIMER_TICKET_CAISSE a 1 : toujours (comme avant). A 0 (ticket automatique) : seulement pour une vente a
     * credit, le carnet (type 3) ; comptant et assurance impriment sans question. Les depots extension et agree
     * (DepotCtr) posent toujours la question.
     */
    questionTicket: function (typeVenteId) {
        return !!this.getTicketCaisse() || String(typeVenteId) === '3';
    },

    checkParamImpressionTicketCaisse: function () {
        const me = this;
        Ext.Ajax.request({
            method: 'GET',
            url: '../api/v1/app-params/key/KEY_IMPRIMER_TICKET_CAISSE',
            success: function (response, options) {
                const result = Ext.JSON.decode(response.responseText, true);
                if (result.success) {
                    me.ticketCaisse = result.data;
                }
            }

        });
    },

    onbtnModifierAyantDroitInfo: function () {
        const me = this, client = me.getClient();
        if (client) {
            me.loadAyantDroits(client.get('lgCLIENTID'));

        }

    },
    onBtnCancelBtnAyantDroit: function () {
        const me = this;
        const win = me.getAyantdroitView();
        win.destroy();
    },
    loadAyantDroits: function (clientId) {
        const me = this;
        /* verrou du double clic (15/10) */
        const fin = window.PrestigeChargement ? PrestigeChargement.verrou('ayants-droit', null, 'Ouverture des ayants droit') : Ext.emptyFn;
        if (!fin) {
            return;
        }
        Ext.Ajax.request({
            method: 'GET',
            url: '../api/v1/client/ayant-droits',
            params: {"clientId": clientId},
            callback: fin,
            success: function (response, options) {
                const result = Ext.JSON.decode(response.responseText, true);
                const ayantDroitWin = Ext.create('testextjs.view.vente.user.AyantDroitGrid');
                me.getAyantdroiGrid().getStore().loadData(result.data);
                ayantDroitWin.show();
            }

        });
    },

    /*
     * Verrou anti-brèche « espèces = 0 » : le message est bloquant et guide
     * vers le bon geste. Une vente réglée entièrement en mobile money doit
     * passer par le mode mobile choisi comme mode principal — pas par le
     * fractionnement espèces + mobile avec 0 F d'espèces (ligne espèces
     * poubelle en base et mode principal erroné dans les stats).
     */
    showMontantRecuRequisMessage: function () {
        const me = this;
        Ext.MessageBox.show({
            title: 'Message d\'erreur',
            width: 550,
            msg: 'Veuillez saisir un montant reçu en espèces supérieur à 0.<br/>'
                    + 'Si le client règle entièrement en mobile money, choisissez directement ce mode '
                    + 'dans la liste des modes de règlement.',
            buttons: Ext.MessageBox.OK,
            icon: Ext.MessageBox.ERROR,
            fn: function (buttonId) {
                if (buttonId === 'ok') {
                    me.getMontantRecu().focus(true, 50);
                }
            }
        });
    },

    /* Champ du second mode de règlement (mobile money) affiché mais sans montant valide. */
    montantExtraVide: function (champ) {
        const valeur = champ.getValue();
        return valeur === null || valeur === undefined || valeur === '' || isNaN(parseInt(valeur, 10));
    },

    showMontantExtraRequisMessage: function () {
        const me = this;
        Ext.MessageBox.show({
            title: 'Message d\'erreur',
            width: 550,
            msg: 'Saisissez le montant du second mode de règlement (mobile money) avant de valider la vente.',
            buttons: Ext.MessageBox.OK,
            icon: Ext.MessageBox.ERROR,
            fn: function (buttonId) {
                if (buttonId === 'ok') {
                    me.getMontantExtra().focus(true, 50);
                }
            }
        });
    },
    handleExtraModePayment: function (netTopay) {
        const me = this;
        // Le fractionnement suppose des espèces réellement reçues : à 0, on ne
        // propose pas de second mode (verrou : Entrée sur le 0 par défaut puis
        // choix d'un mode mobile = vente 100% mobile déguisée en espèces)
        const especesSaisies = parseInt(me.getMontantRecu().getValue(), 10) || 0;
        if (especesSaisies <= 0) {
            me.showMontantRecuRequisMessage();
            return;
        }
        // Message explicite (retour lot 3, point 4) : montant de la vente, montant
        // saisi en rouge gras, et la difference a couvrir en gras.
        const difference = netTopay - especesSaisies;
        Ext.MessageBox.show({
            title: 'Avertissement',
            /* retour du 04/12 (point 6) : deux lignes lisibles, chacune d'un tenant (le « ? » restait seul sur une
             * 3e ligne) ; la fenetre est assez large pour la plus longue, montants a 7 chiffres compris */
            width: 680,
            msg: '<div class="vp-avert-montant" style="white-space:nowrap;line-height:1.6;">'
                    + '⚠ Le montant de la vente est de <span style="font-weight:900;font-size:1.05rem;">'
                    + Ext.util.Format.number(netTopay, '0,000.') + '&nbsp;F</span>, vous avez saisi '
                    + '<span style="color:#C0392B;font-weight:900;font-size:1.05rem;">'
                    + Ext.util.Format.number(especesSaisies, '0,000.') + '&nbsp;F</span>.</div>'
                    + '<div class="vp-avert-montant" style="white-space:nowrap;line-height:1.6;">'
                    + 'Voulez-vous associer un autre mode de paiement pour la différence de '
                    + '<span style="font-weight:900;font-size:1.05rem;">'
                    + Ext.util.Format.number(difference, '0,000.') + '&nbsp;F</span>&nbsp;?</div>',
            buttons: Ext.MessageBox.YESNO,
            icon: Ext.MessageBox.WARNING,
            fn: function (buttonId) {

                if (buttonId === "yes") {
                    Ext.create('testextjs.view.vente.ReglementGrid').show();

                } else {
                    me.getMontantRecu().focus(true, 50);
                }
            }
        });
    },
    onModeReglementGridRowSelect: function (g, record) {
        const me = this;
        const modeRegelement = record[0].data;
        me.onModeReglementSelect(modeRegelement);
    },
    onClientStandarGridRowSelect: function (g, record) {
        const me = this;
        console.warn(record);
        const client = record[0].data;
        me.updateClientStandard(client);

    },

    /* Logo de l'operateur sur le bouton « Associer un autre paiement mobile » : celui du second mode choisi,
       l'icone generique sinon ou si le fichier manque. */
    poserLogoBoutonExtra: function (libelle) {
        const me = this;
        const bouton = me.getBtnExtraMode();
        if (!bouton) {
            return;
        }
        const generique = 'resources/images/icons/fam/paiement-mobile.png';
        const nom = String(libelle || '').normalize('NFD').toUpperCase().replace(/[^A-Z0-9]/g, '');
        /* Retour du 03/12 : second mode engage, le bouton partage sa ligne avec le montant ; il ne garde
         * que le logo (le nom du mode est l'etiquette du montant). Sans second mode, le texte revient. */
        if (bouton._texteInitial === undefined) {
            bouton._texteInitial = bouton.text;
        }
        bouton.setText(nom ? '' : bouton._texteInitial);
        /* plan du 21/12, point 7 : le logo seul remplit le cadre du bouton (vente-theme.css) */
        if (nom || bouton.hasCls('vp-btn-extra-logo')) {
            bouton[nom ? 'addCls' : 'removeCls']('vp-btn-extra-logo');
            bouton.setWidth(nom ? 36 : undefined);
        }
        if (!nom) {
            bouton.setIcon(generique);
            return;
        }
        const image = new Image();
        image.onload = function () {
            if (!bouton.isDestroyed) {
                bouton.setIcon('resources/images/modes/' + nom + '.png');
            }
        };
        image.onerror = function () {
            if (!bouton.isDestroyed) {
                bouton.setIcon(generique);
            }
        };
        image.src = 'resources/images/modes/' + nom + '.png';
    },

    onModeReglementSelect: function (modeRegelement) {
        const me = this;
        if (Ext.isEmpty(me.getClient())) {
            me.showAndHideInfosStandardClient(true);
        }
        me.extraModeReglementId = modeRegelement.id;
        const montantExtra = me.getMontantExtra();
        montantExtra.show();
        me.onBtnCancelModeReglement();
        montantExtra.labelWidth = Math.max(70, modeRegelement.libelle.length * 10 + 16);
        me._extraModeBaseLabel = modeRegelement.libelle.toUpperCase();
        montantExtra.setFieldLabel(me._extraModeBaseLabel);
        // le bouton du second mode prend le logo de l'operateur choisi
        me.poserLogoBoutonExtra(modeRegelement.libelle);
        if (me.isMobileMode(me.getVnotypeReglement().getValue())) {
            // Fractionnement mobile + mobile : on déverrouille la saisie de la part
            // du mode principal, le complément se calcule dans montantExtra
            const montantRecu = me.getMontantRecu();
            montantRecu.setReadOnly(false);
            montantRecu.setValue(0);
        } else if (me.getVnotypeReglement().getValue() === '1') {
            // Espèces + mobile : le montant mobile devient saisissable
            // (pré-rempli avec le complément), quel que soit le type de vente
            // (comptant, assurance, carnet) — même écran règlement partout.
            // Permet le cas « espèces tendues supérieures à la part due » :
            // la monnaie se rend sur les espèces. Toute la mécanique de
            // confirmation (Entrée, cadenas, verrou implicite) suit ce flag.
            montantExtra.setReadOnly(false);
        }
        me.handleExtraAmountInputValue();
        // second mode engagé : le bouton « associer un client » n'a plus lieu d'etre
        me.refreshBtnClientComptant();
        if (Ext.isEmpty(me.getClient())) {
            // La fenêtre « client lié » vient de s'ouvrir : le focus est dans
            // son champ de recherche ; il reviendra à l'encaissement après le
            // choix du client (focusAfterClientAction). Ne pas voler le focus
            // sous la fenêtre modale.
            return;
        }
        me.focusEncaissement();
    },

    resetExtraModeCmp: function () {
        const me = this;
        const caseUtiliser = Ext.ComponentQuery.query('doventemanager #contenu #utiliserPoints')[0];
        if (caseUtiliser && !caseUtiliser.isDestroyed && caseUtiliser.getValue()) {
            me._fideliteAuto = true;
            caseUtiliser.setValue(false);
            me._fideliteAuto = false;
        }
        const caseTicket = Ext.ComponentQuery.query('doventemanager #contenu #utiliserTicketMonnaie')[0];
        if (caseTicket && !caseTicket.isDestroyed && caseTicket.getValue()) {
            me._ticketMonnaieAuto = true;
            caseTicket.setValue(false);
            me._ticketMonnaieAuto = false;
        }
        const montantExtra = me.getMontantExtra();
        montantExtra.setFieldLabel('');
        me._extraModeBaseLabel = null;
        me._extraAutoSetting = true;
        montantExtra.setValue(null);
        me._extraAutoSetting = false;
        montantExtra.setReadOnly(true); // re-verrouille (saisissable seulement en espèces comptant)
        montantExtra.hide();
        me.extraModeReglementId = null;
        me.poserLogoBoutonExtra(null);
        me.extraModeManualAmount = false;
        me.getBtnExtraMode()?.hide();
        // plus de second mode engagé : le bouton « associer un client » revient si especes pures
        me.refreshBtnClientComptant();
        // Ne pas voler le focus si la fenêtre « client lié » est ouverte
        // (son champ de recherche doit garder la main)
        if (!Ext.ComponentQuery.query('clientLambda').length) {
            me.getMontantRecu().focus(true, 50);
        }
    },

    handleExtraAmountInputValue: function () {
        const me = this;
        if (me.getExtraModeReglementId()) {
            const data = me.getNetAmountToPay();
            if (!data) {
                /* J24 : net pas encore recu, rien a repartir */
                return;
            }
            const netTopay = data.montantNet;
            const montantRecu = me.getMontantRecu().getValue();
            // Montant mobile confirmé (flux espèces comptant) : on ne l'écrase
            // plus, on rafraîchit seulement la monnaie affichée. Exception : si
            // le net à payer est repassé SOUS la part mobile (article retiré,
            // remise...), la répartition n'a plus de sens — on la déverrouille
            // et on repasse en complément automatique (nouvelle validation).
            if (me.extraModeManualAmount) {
                const extraConfirme = parseInt(me.getMontantExtra().getValue(), 10) || 0;
                if (!(netTopay > 0 && extraConfirme > parseInt(netTopay, 10))) {
                    const totalSaisie = (parseInt(montantRecu, 10) || 0) + extraConfirme;
                    me.montantRecuHandler(me, me.getVnotypeReglement().getValue(), totalSaisie, data);
                    return;
                }
                me.extraModeManualAmount = false;
                me.updateExtraModeLockIndicator(false);
            }
            // montant reçu effacé (champ vide) : complément calculé sur 0, jamais sur NaN
            const montantExtraValue = netTopay - (parseInt(montantRecu, 10) || 0);
            const montantExtra = me.getMontantExtra();
            me._extraAutoSetting = true;
            if (montantExtraValue <= 0) {
                montantExtra.setValue(0);
                montantExtra.hide();
            } else {
                if (!montantExtra.isVisible()) {
                    montantExtra.show();
                }
                montantExtra.setValue(montantExtraValue);

            }
            me._extraAutoSetting = false;

        }

    },
    /*
     * Saisie manuelle du montant du second mode (espèces + mobile, comptant) :
     * le client fixe sa part mobile ; les espèces tendues peuvent dépasser la
     * part due, la monnaie (total - net) se rend en espèces. Le montant mobile
     * est plafonné au net (pas de monnaie sur du mobile).
     */
    montantExtraChangeListener: function (field) {
        const me = this;
        if (me._extraAutoSetting) {
            return; // écriture programmatique (complément automatique)
        }
        if (!me.getExtraModeReglementId() || me.getVnotypeReglement().getValue() !== '1') {
            return; // saisissable uniquement dans le flux espèces
        }
        const data = me.getNetAmountToPay();
        if (!data) {
            return;
        }
        const netTopay = parseInt(data.montantNet, 10) || 0;
        const saisie = parseInt(field.getValue(), 10) || 0;
        if (netTopay > 0 && saisie > netTopay) {
            field.setValue(netTopay); // re-déclenche le change avec la valeur plafonnée
            return;
        }
        me.extraModeManualAmount = true;
        me.updateExtraModeLockIndicator(true);
        // met à jour la monnaie affichée : total saisi (espèces + mobile) vs net
        const totalSaisie = (parseInt(me.getMontantRecu().getValue(), 10) || 0) + saisie;
        me.montantRecuHandler(me, '1', totalSaisie, data);
    },
    /*
     * Entrée dans le champ du 2e mode.
     * Flux espèces + mobile (comptant) : confirme la part mobile proposée (elle
     * ne sera plus recalculée quand les espèces tendues dépasseront le net) et
     * renvoie le focus dans le montant reçu — la caissière y saisit le billet
     * remis (ex. 2 000 F) et la monnaie se calcule sur les espèces uniquement.
     * Autres flux (mobile + mobile...) : comportement historique, même clôture
     * que le bouton « Terminer la vente ».
     */
    onMontantExtraKey: function (field, e, options) {
        const me = this;
        if (e.getKey() !== e.ENTER) {
            return;
        }
        if (me.getExtraModeReglementId() && me.getVnotypeReglement().getValue() === '1'
                && !field.readOnly) {
            const saisie = parseInt(field.getValue(), 10) || 0;
            if (saisie > 0) {
                me.extraModeManualAmount = true;
                me.updateExtraModeLockIndicator(true);
            }
            me.getMontantRecu().focus(true, 50);
            return;
        }
        me.onMontantRecuVnoKey(field, e, options);
    },
    /*
     * Cadenas sur le libellé de la part mobile : signale à la caissière que le
     * montant est confirmé et ne sera plus modifié automatiquement.
     */
    updateExtraModeLockIndicator: function (locked) {
        const me = this;
        const montantExtra = me.getMontantExtra();
        if (!montantExtra || !me._extraModeBaseLabel) {
            return;
        }
        montantExtra.setFieldLabel(me._extraModeBaseLabel + (locked ? ' 🔒' : ''));
    },
    onBtnCancelModeReglement: function () {
        const me = this;
        const win = me.getReglementGrid();
        // La grille des modes peut ne pas etre ouverte : bascule d'operateur par
        // une tuile de la selection rapide (retour lot 3, point 2)
        if (win && !win.destroyed) {
            win.destroy();
        }
    },
    onBtnModeReglementClick: function (grid, rowIndex, colIndex) {
        const me = this;
        const modeRegelement = grid.getStore().getAt(colIndex);
        me.onModeReglementSelect(modeRegelement?.data);
    },

    buildModeReglements: function (typeReglement, netToPay) {
        const me = this;
        let reglements = [];
        if (typeReglement === '1') {
            const extraModeId = me.getExtraModeReglementId();
            const montantRecu = me.getMontantRecu().getValue();
            const montantExtra = me.getMontantExtra()?.getValue();
            if (!Ext.isEmpty(extraModeId) && montantExtra) {
                // Part espèces réellement due = net - part mobile : si les espèces
                // tendues dépassent (monnaie à rendre), on n'enregistre que la part
                // due — la monnaie est portée par montantRecu/montantRemis.
                // Cas exact (total = net) : partEspeces = montantRecu, comme avant.
                const partEspeces = Math.min(montantRecu, netToPay - montantExtra);

                reglements.push(
                        {
                            "typeReglement": extraModeId,
                            "montant": montantExtra,
                            "montantAttentu": montantExtra,
                            "montantVerse": montantExtra
                        },
                        {
                            "typeReglement": typeReglement,
                            "montant": partEspeces,
                            "montantAttentu": partEspeces,
                            // Montant réellement tendu par le client : c'est lui
                            // qui s'imprime sur le ticket (la monnaie figure en bas).
                            "montantVerse": montantRecu
                        }
                );
            } else {
                reglements.push(
                        {
                            "typeReglement": typeReglement,
                            "montant": montantRecu,
                            "montantAttentu": montantRecu
                        }
                );

            }
        } else if (me.isMobileMode(typeReglement) && !Ext.isEmpty(me.getExtraModeReglementId())
                && me.getMontantExtra()?.getValue()
                && (me.getTypeVenteCombo().getValue() === '1' || me.getTypeVenteCombo().getValue() === '2')) {
            // Fractionnement mobile + mobile (vente comptant, et assurance depuis le 12/12 ; pas en carnet) :
            // part du mode principal saisie + complément sur le mode extra
            const extraModeId = me.getExtraModeReglementId();
            const montantExtra = me.getMontantExtra().getValue();
            const montantPrincipal = me.getMontantRecu().getValue();
            reglements.push(
                    {
                        "typeReglement": extraModeId,
                        "montant": montantExtra,
                        "montantAttentu": montantExtra,
                        "montantVerse": montantExtra
                    },
                    {
                        "typeReglement": typeReglement,
                        "montant": montantPrincipal,
                        "montantAttentu": montantPrincipal,
                        "montantVerse": montantPrincipal
                    }
            );
        } else {
            reglements.push(
                    {
                        "typeReglement": typeReglement,
                        "montant": netToPay,
                        "montantAttentu": netToPay
                    }
            );
        }

        return reglements;
    },

    /**
     * Recherche une prévente par N° ticket (strREF) ou UUID et recharge via loadExistantSale(...).
     */
    onPreventeSearchClick: function () {
        var me = this,
                field = me.getPreventeSearchField(),
                value = (field && field.getValue ? Ext.String.trim(field.getValue()) : '');

        if (!value) {
            // Si aucun critère de recherche, ouvrir la fenêtre avec toutes les préventes
            me.openPreventeSearchWindow();
            return;
        }

        // Recherche directe si une valeur est spécifiée
        me.searchAndLoadPrevente(value);
    },

    onPreventeFieldSpecialKey: function (field, e) {
        if (e.getKey() === e.ENTER) {
            this.onPreventeSearchClick();
        }
    },

    searchAndLoadPrevente: function (value) {
        var me = this;
        /* verrou du double clic / Entree repetee (15/10) : une seule recherche, un seul chargement de vente */
        var fin = window.PrestigeChargement ? PrestigeChargement.verrou('recherche-prevente', null, 'Recherche de la vente') : Ext.emptyFn;
        if (!fin) {
            return;
        }

        /* retour du 25/10 : separateur mal lu par la douchette (« 261025)00145 ») remis a sa place, et montre */
        value = window.PrestigeReferenceVente ? PrestigeReferenceVente.normaliser(value) : value;
        /* demande du 28/10 : « 5 » = prevente du jour n° 5 */
        value = window.PrestigeReferenceVente ? PrestigeReferenceVente.completerNumeroDuJour(value) : value;
        me.afficherStatutRecherche(null);
        if (me.getPreventeSearchField() && me.getPreventeSearchField().getValue() !== value) {
            me.getPreventeSearchField().setValue(value);
        }
        var isUuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(value);

        if (isUuid) {
            Ext.Ajax.request({
                method: 'GET',
                url: '../api/v1/ventestats/' + value,
                callback: fin,
                success: function (response) {
                    var result = Ext.decode(response.responseText, true);
                    if (result && result.data && result.data.lgPREENREGISTREMENTID) {
                        /* retour du 25/11 : rappel verifie au serveur, comme dans la fenetre ; refus sur la ligne */
                        me.rappelerEtCharger(result.data.lgPREENREGISTREMENTID, function (msg) {
                            me.introuvable(msg);
                        }, function () {
                            me.viderRecherchePrevente();
                        });
                    } else {
                        me.introuvable('Aucune vente en attente pour ce ticket');
                    }
                },
                failure: function () {
                    Ext.Msg.alert('Erreur', 'Impossible de récupérer la prévente demandée.', me.reprendreRecherchePrevente, me);
                }
            });
            return;
        }

        // Recherche par référence
        Ext.Ajax.request({
            method: 'GET',
            url: '../api/v1/ventestats/preventes',
            callback: fin,
            params: {
                statut: 'is_Process',
                query: value,
                page: 1,
                start: 0,
                limit: 50
            },
            success: function (response) {
                var result = Ext.decode(response.responseText, true) || {},
                        data = result.data || [];

                if (!data.length) {
                    me.introuvableNumero(value);
                    return;
                }

                if (data.length === 1) {
                    // Si un seul résultat, charger directement
                    /* retour du 25/11 : rappel verifie au serveur, comme dans la fenetre ; refus sur la ligne */
                    me.rappelerEtCharger(data[0].lgPREENREGISTREMENTID, function (msg) {
                        me.introuvable(msg);
                    }, function () {
                        me.viderRecherchePrevente();
                    });
                } else {
                    // Si plusieurs résultats, la fenêtre des ventes en attente s'ouvre sur ce filtre.
                    me.openPreventeSearchWindow(value);
                }
            },
            failure: function () {
                Ext.Msg.alert('Erreur', 'La recherche a échoué.', me.reprendreRecherchePrevente, me);
            }
        });
    },

    /* demande du 28/10 (point 3) : vente retrouvee et chargee -> zone de recherche videe, prete pour le scan suivant ;
     * le numero charge est rappele en vert sur la meme ligne */
    viderRecherchePrevente: function () {
        var field = this.getPreventeSearchField();
        if (field && !field.destroyed) {
            this.afficherStatutRecherche('ok', field.getValue() + ' chargée');
            field.setValue('');
        }
        this.majNombreAttente();
    },

    /* demande du 28/10 : ticket scanne hors de la zone de recherche (PrestigeScanVente) */
    onScanVente: function (field, valeur) {
        if (!field || field.destroyed) {
            return;
        }
        field.setValue(valeur);
        this.searchAndLoadPrevente(valeur);
    },

    introuvableNumero: function (valeur) {
        /* retour du 01/12 : numero hors de la file d'attente -> son etat (en cours sur un poste, interrompue, validee)
         * sur la meme ligne, a la place de « Aucune vente en attente » */
        var me = this, defaut = 'Aucune vente en attente avec ce numéro';
        Ext.Ajax.request({
            method: 'GET',
            url: '../api/v1/vente-saisie/reference',
            params: {ref: valeur},
            success: function (r) {
                var d = Ext.decode(r.responseText, true) || {};
                me.introuvable(d.msg || defaut);
            },
            failure: function () {
                me.introuvable(defaut);
            }
        });
    },

    /* demande du 28/10 (point 3) : vente introuvable -> message sur la meme ligne (pas de fenetre), saisie
     * preselectionnee pour le scan suivant */
    introuvable: function (texte) {
        this.afficherStatutRecherche('erreur', texte);
        this.reprendreRecherchePrevente();
        this.majNombreAttente();
    },

    afficherStatutRecherche: function (type, texte) {
        const me = this, field = me.getPreventeSearchField(), vue = field ? field.up('doventemanager') : null;
        const statut = vue ? vue.down('#preventeStatut') : null;
        if (me.statutRechercheMinuteur) {
            clearTimeout(me.statutRechercheMinuteur);
            me.statutRechercheMinuteur = null;
        }
        if (field && !field.destroyed && field.rendered) {
            field.removeCls(['vp-recherche-ok', 'vp-recherche-erreur']);
            if (type) {
                field.addCls(type === 'ok' ? 'vp-recherche-ok' : 'vp-recherche-erreur');
            }
        }
        if (statut && !statut.destroyed) {
            statut.update(type ? '<span class="vp-recherche-' + type + '-texte">' + Ext.String.htmlEncode(texte || '') + '</span>' : '');
        }
        if (type === 'ok') {
            me.statutRechercheMinuteur = setTimeout(function () {
                me.afficherStatutRecherche(null);
            }, 5000);
        }
    },

    majNombreAttente: function () {
        const field = this.getPreventeSearchField(), vue = field ? field.up('doventemanager') : null;
        if (vue && !vue.destroyed && vue.majNombreAttente) {
            vue.majNombreAttente();
        }
    },

    /* demande du 28/10 (point 3) : vente non retrouvee -> saisie preselectionnee, le scan suivant la remplace */
    reprendreRecherchePrevente: function () {
        var field = this.getPreventeSearchField();
        if (field && !field.destroyed && field.rendered) {
            field.focus(true, 50);
        }
    },

    openPreventePicker: function (rows) {
        var me = this;

        var store = Ext.create('Ext.data.Store', {
            fields: [
                'lgPREENREGISTREMENTID', 'strREF', 'userFullName', 'heure', 'intPRICE'
            ],
            data: rows
        });

        var grid = Ext.create('Ext.grid.Panel', {
            store: store,
            border: true,
            columns: [{
                    text: 'N° Ticket',
                    dataIndex: 'strREF',
                    flex: 1
                }, {
                    text: 'Heure',
                    dataIndex: 'heure',
                    width: 100
                }, {
                    text: 'Caissier',
                    dataIndex: 'userFullName',
                    flex: 1
                }, {
                    text: 'Montant',
                    dataIndex: 'intPRICE',
                    width: 110,
                    renderer: function (v) {
                        return Ext.util.Format.number(v, '0,000') + ' F';
                    }
                }],
            listeners: {
                itemdblclick: function (view, rec) {
                    me.loadExistantSale(rec.get('lgPREENREGISTREMENTID'));
                    view.up('window').close();
                }
            }
        });

        var win = Ext.create('Ext.window.Window', {
            title: 'Sélectionnez une prévente',
            modal: true,
            width: 700,
            height: 400,
            layout: 'fit',
            items: [grid],
            buttons: [{
                    text: 'Charger',
                    handler: function () {
                        var rec = grid.getSelectionModel().getSelection()[0];
                        if (rec) {
                            me.loadExistantSale(rec.get('lgPREENREGISTREMENTID'));
                            win.close();
                        } else {
                            Ext.Msg.alert('Info', 'Sélectionnez une ligne.');
                        }
                    }
                }, {
                    text: 'Annuler',
                    handler: function () {
                        win.close();
                    }
                }]
        });
        win.show();
    },

    /**
     * Ouverture d'une vente en attente, depuis la fenetre « Ventes en attente » ou par son numero (zone « N° ticket /
     * scan »). Retour du 25/11 : la recherche par numero ouvrait la vente sans le controle du serveur (droit de
     * reprise ignore, rappel non trace, vente ouverte sur deux postes). Les deux chemins passent ici : rappel verifie
     * au serveur (droit, vente en attente et non en cours de saisie ailleurs) ; la vente ouverte ici, s'il y en a
     * une, est d'abord mise en attente, comme avant. refus(msg) : message du refus (bandeau par defaut) ;
     * avant() : appele juste avant l'ouverture.
     */
    rappelerEtCharger: function (id, refus, avant) {
        const me = this;
        refus = refus || function (msg) {
            window.PrestigeSaisieVente.bandeau(msg);
        };
        avant = avant || Ext.emptyFn;
        /* ecran de prevente : la vente n'y est que consultee (ni encaissement ni cloture, pas de signal, pas une prise
         * en caisse) ; un rappel la mettrait « en cours » sans poste qui la tienne, et la caisse ne pourrait plus la
         * rappeler (test-prevente-scan-vue-0911) */
        if (me.getCategorie() === 'PREVENTE') {
            avant();
            me.loadExistantSale(id);
            return;
        }
        /* cahier du 24/11, point 2 : rappel verifie au serveur (droit, vente en attente et non en cours de
         * saisie ailleurs) ; la vente ouverte ici, s'il y en a une, est d'abord mise en attente, comme avant */
        if (!window.PrestigeSaisieVente) {
            avant();
            me.loadExistantSale(id);
            return;
        }
        const ouvrir = function () {
            window.PrestigeSaisieVente.rappeler(id, function () {
                avant();
                me.loadExistantSale(id);
            }, refus);
        };
        const courante = me.current && me.current.lgPREENREGISTREMENTID;
        const grille = me.getVnogrid && me.getVnogrid();
        if (courante && courante !== id && me.getCategorie() !== 'PREVENTE' && grille
                && grille.getStore().getCount() > 0 && window.PrestigeSaisieVente.choixRappel) {
            /* retours du 25/11 (1.6) : la vente ouverte a des produits -> l'utilisateur choisit */
            window.PrestigeSaisieVente.choixRappel({
                attente: function (ok, ko) {
                    window.PrestigeSaisieVente.attente(courante, function () {
                        ok();
                        ouvrir();
                    }, ko);
                },
                abandonner: function (ok, ko) {
                    window.PrestigeSaisieVente.supprimer(courante, function () {
                        Ext.Ajax.request({
                            method: 'POST',
                            url: '../api/v1/ventestats/remove/' + encodeURIComponent(courante),
                            callback: function () {
                                ok();
                                me.libererRappelVente();
                                ouvrir();
                            }
                        });
                    }, ko);
                }
            });
            return;
        }
        if (courante && courante !== id && me.getCategorie() !== 'PREVENTE') {
            window.PrestigeSaisieVente.attente(courante, ouvrir, refus);
            return;
        }
        ouvrir();
    },

    /**
     * Ventes en attente (maquette validee le 30/09) : nouvelle fenetre du theme commun, liste en cartes et detail,
     * premiere prevente ouverte d'office, fleches et Entree. Le rappel passe par loadExistantSale, comme avant.
     * {@code filtre} : texte de recherche deja tape a la caisse.
     */
    openPreventeSearchWindow: function (filtre) {
        const me = this;
        const fenetre = Ext.create('testextjs.view.vente.VentesAttenteFenetre', {
            filtreInitial: filtre || '',
            /* retour du 25/11 : meme rappel que la recherche par numero (rappelerEtCharger) */
            surRappel: function (id) {
                me.rappelerEtCharger(id);
            }
        });
        fenetre.show();
        return fenetre;
    },

    buildPreventeListPanel: function () {
        const me = this;

        return {
            xtype: 'panel',
            title: 'LISTE DES PRÉVENTES',
            width: 650, // Légèrement plus large pour les nouvelles colonnes
            margin: '0 15 0 0', // Plus de marge à droite
            layout: 'fit',
            items: [{
                    xtype: 'grid',
                    itemId: 'preventeListGrid',
                    selModel: {
                        selType: 'rowmodel',
                        mode: 'SINGLE'
                    },
                    store: Ext.create('Ext.data.Store', {
                        fields: [
                            'lgPREENREGISTREMENTID', 'strREF', 'intPRICE', 'lgTYPEVENTEID', 'strTYPEVENTENAME',
                            'userFullName', 'dtUPDATED', 'heure', 'items', 'userCaissierName'
                        ],
                        pageSize: 20,
                        proxy: {
                            type: 'ajax',
                            url: '../api/v1/ventestats/preventes',
                            reader: {
                                type: 'json',
                                root: 'data',
                                totalProperty: 'total'
                            }
                        },
                        sorters: [{
                                property: 'heure',
                                direction: 'DESC' // ou 'DESC' pour ordre décroissant
                            }]
                    }),
                    columns: [{
                            text: 'N° Ticket',
                            dataIndex: 'strREF',
                            flex: 1
                        }, {
                            text: 'Montant',
                            dataIndex: 'intPRICE',
                            width: 100,
                            renderer: function (v) {
                                return Ext.util.Format.number(v, '0,000') + ' F';
                            }
                        }, {
                            text: 'Type',
                            dataIndex: 'strTYPEVENTENAME',
                            width: 120,
                            renderer: function (v, meta, record) {
                                // Utiliser strTYPEVENTENAME si disponible, sinon mapper lgTYPEVENTEID
                                if (v)
                                    return v;

                                var typeId = record.get('lgTYPEVENTEID');
                                var typeMap = {
                                    '1': 'AU COMPTANT',
                                    '2': 'ASSURANCE_MUTUELLE',
                                    '3': 'CARNET',
                                    '4': 'DEPOT AGRE',
                                    '5': 'DEPOT EXTENSION'
                                };
                                return typeMap[typeId] || typeId;
                            }
                        }, {
                            text: 'Date',
                            dataIndex: 'dtUPDATED',
                            width: 100,
                            renderer: function (v) {
                                if (!v)
                                    return '';
                                // Formater la date si nécessaire
                                return v.length > 10 ? v.substring(0, 10) : v;
                            }
                        }, {
                            text: 'Heure',
                            dataIndex: 'heure',
                            width: 80,
                            sortable: true,
                            renderer: function (v, meta, record) {
                                if (v)
                                    return v;
                                // Extraire l'heure de dtUPDATED si disponible
                                var dateStr = record.get('dtUPDATED');
                                if (dateStr && dateStr.length > 10) {
                                    return dateStr.substring(11, 16); // HH:MM
                                }
                                return '';
                            }
                        }, {
                            text: 'Caissier',
                            dataIndex: 'userFullName',
                            flex: 1
                        }, {
                            /* demande 62 (point 3b) : prevente deja payee par mobile money a la borne */
                            text: 'Paiement mobile',
                            itemId: 'colPaiementMobile',
                            sortable: false,
                            menuDisabled: true,
                            flex: 1,
                            renderer: function (v, meta, record) {
                                const pm = record.raw && record.raw.paiementMobile;
                                if (!pm) {
                                    return '';
                                }
                                meta.tdCls = 'vp-paye-mobile-cellule';
                                return 'Payée ' + Ext.String.htmlEncode(pm.operateurLibelle || '') + ' '
                                        + Ext.util.Format.number(pm.montant, '0,000') + ' F';
                            }
                        }],
                    listeners: {
                        selectionchange: function (selModel, selected) {
                            if (selected.length > 0) {
                                const record = selected[0];
                                console.log('Prévente sélectionnée:', record.data);
                                console.log('ID de la prévente:', record.get('lgPREENREGISTREMENTID'));

                                // VÉRIFICATION AVANT CHARGEMENT
                                const preventeId = record.get('lgPREENREGISTREMENTID');
                                if (!preventeId) {
                                    console.error('ID de prévente non trouvé dans le record:', record.data);
                                    Ext.Msg.alert('Erreur', 'Impossible de récupérer l\'identifiant de la prévente.');
                                    return;
                                }

                                me.loadPreventeDetails(record);
                            }
                        }
                    },
                    dockedItems: [{
                            xtype: 'pagingtoolbar',
                            dock: 'bottom',
                            store: this.store,
                            displayInfo: true
                        }, {
                            xtype: 'toolbar',
                            dock: 'top',
                            items: [{
                                    xtype: 'textfield',
                                    itemId: 'preventeFilterField',
                                    emptyText: 'Rechercher dans les résultats...',
                                    width: 300,
                                    enableKeyEvents: true,
                                    listeners: {
                                        specialkey: function (field, e) {
                                            if (e.getKey() === e.ENTER) {
                                                me.filterPreventes(field.getValue());
                                            }
                                        }
                                    }
                                }, {
                                    xtype: 'button',
                                    text: 'Actualiser',
                                    iconCls: 'refresh',
                                    handler: function () {
                                        me.loadAllPreventes();
                                    }
                                }]
                        }]
                }]
        };
    },

// Dans buildPreventeDetailPanel, modifiez la hauteur et les marges :
    buildPreventeDetailPanel: function () {
        const me = this;

        return {
            xtype: 'panel',
            title: 'DÉTAILS DE LA PRÉVENTE',
            flex: 1.3,
            margin: '0 0 0 10',
            layout: 'fit',
            items: [{
                    /* Un panneau et non un simple conteneur : c'est ce qui permet d'AMARRER les
                     * deux boutons en bas (voir dockedItems), tout en restant le composant que le
                     * reste du code retrouve par down('#preventeDetailContainer'). */
                    xtype: 'panel',
                    border: false,
                    itemId: 'preventeDetailContainer',
                    layout: {
                        type: 'vbox',
                        align: 'stretch'
                    },
                    /* Le defilement est confie a ExtJS, plus a une hauteur maximale en CSS.
                     *
                     * Une prevente de trente-cinq articles faisait deborder ce conteneur : le CSS
                     * bornait la hauteur de l'element sans qu'ExtJS en sache rien, et le bas de la
                     * pile - les boutons - sortait de la zone visible. Avec autoScroll, c'est la
                     * mise en page qui borne le conteneur et fait defiler le trop-plein. */
                    autoScroll: true,
                    items: [{
                            xtype: 'container',
                            layout: 'hbox',
                            height: 250, // AUGMENTER la hauteur pour les informations générales
                            style: {
                                'min-height': '250px' // Garantir une hauteur minimale
                            },
                            items: [{
                                    xtype: 'container',
                                    flex: 1,
                                    layout: 'vbox',
                                    items: [{
                                            xtype: 'fieldset',
                                            title: 'Informations générales',
                                            flex: 1,
                                            width: 350,
                                            margin: '0 5 10 3',
                                            layout: 'anchor',
                                            cls: 'centered-fieldset-title', // Classe pour centrer le titre
                                            defaults: {
                                                anchor: '100%',
                                                labelWidth: 120
                                            },
                                            items: [{
                                                    xtype: 'displayfield',
                                                    itemId: 'preventeIdField',
                                                    fieldLabel: 'Prévente #'
                                                }, {
                                                    xtype: 'displayfield',
                                                    itemId: 'typeField',
                                                    fieldLabel: 'Type'
                                                }, {
                                                    xtype: 'displayfield',
                                                    itemId: 'montantField',
                                                    fieldLabel: 'Montant total'
                                                }, {
                                                    xtype: 'displayfield',
                                                    itemId: 'articlesField',
                                                    fieldLabel: 'Articles'
                                                }, {
                                                    xtype: 'displayfield',
                                                    itemId: 'caissierField',
                                                    fieldLabel: 'Caissier'
                                                }, {
                                                    xtype: 'displayfield',
                                                    itemId: 'heureField',
                                                    fieldLabel: 'Heure'
                                                }]
                                        }]
                                }, {
                                    xtype: 'container',
                                    flex: 1,
                                    layout: 'vbox',
                                    items: [{
                                            xtype: 'fieldset',
                                            title: 'Informations client et assurance',
                                            flex: 1,
                                            width: 350,
                                            margin: '0 5 10 0',
                                            layout: 'anchor',
                                            cls: 'centered-fieldset-title', // Classe pour centrer le titre
                                            style: {
                                                'border-right': '1px solid #B5B8C8' // Forcer l'affichage du bord droit
                                            },
                                            defaults: {
                                                anchor: '100%',
                                                labelWidth: 120
                                            },
                                            items: [{
                                                    xtype: 'displayfield',
                                                    itemId: 'matriculeField',
                                                    fieldLabel: 'Matricule'
                                                }, {
                                                    xtype: 'displayfield',
                                                    itemId: 'clientField',
                                                    fieldLabel: 'Client'
                                                }, {
                                                    xtype: 'displayfield',
                                                    itemId: 'assuranceField',
                                                    fieldLabel: 'Assurance'
                                                }, {
                                                    xtype: 'displayfield',
                                                    itemId: 'pourcentageField',
                                                    fieldLabel: 'Pourcentage'
                                                }, {
                                                    xtype: 'displayfield',
                                                    itemId: 'numBonField',
                                                    fieldLabel: 'N° Bon'
                                                }, {
                                                    xtype: 'displayfield',
                                                    itemId: 'partClientField',
                                                    fieldLabel: 'Part Client'
                                                }, {
                                                    xtype: 'displayfield',
                                                    itemId: 'partTPField',
                                                    fieldLabel: 'Part TP'
                                                }]
                                        }]
                                }]
                        }, {
                            xtype: 'grid',
                            itemId: 'articlesGrid',
                            title: 'Articles de la prévente',
                            flex: 1,
                            margin: '25 0 10 0', // AUGMENTER la marge supérieure pour descendre la grille
                            minHeight: 200, // Hauteur minimale
                            style: {
                                'margin-top': '25px' // Forcer la marge supérieure
                            },
                            store: Ext.create('Ext.data.Store', {
                                fields: [
                                    'intCIP', 'strDESCRIPTION', 'intPRICEUNITAIR',
                                    'intQUANTITY', 'intPRICE', 'produit'
                                ]
                            }),
                            columns: [{
                                    text: 'Code CIP',
                                    dataIndex: 'intCIP',
                                    width: 100,
                                    renderer: function (v, meta, record) {
                                        if (v)
                                            return v;
                                        var produit = record.get('produit');
                                        return produit ? produit.intCIP : '';
                                    }
                                }, {
                                    text: 'Désignation',
                                    dataIndex: 'strDESCRIPTION',
                                    flex: 2,
                                    renderer: function (v, meta, record) {
                                        if (v)
                                            return v;
                                        var produit = record.get('produit');
                                        return produit ? produit.strDESCRIPTION : '';
                                    }
                                }, {
                                    text: 'Prix unitaire',
                                    dataIndex: 'intPRICEUNITAIR',
                                    width: 100,
                                    renderer: function (v) {
                                        return v ? Ext.util.Format.number(v, '0,000') + ' F' : '';
                                    }
                                }, {
                                    text: 'Qté',
                                    dataIndex: 'intQUANTITY',
                                    width: 60
                                }, {
                                    text: 'Total',
                                    dataIndex: 'intPRICE',
                                    width: 100,
                                    renderer: function (v) {
                                        return v ? Ext.util.Format.number(v, '0,000') + ' F' : '';
                                    }
                                }]
                        }],
                    /* Les deux boutons sont AMARRES au bas du panneau : ils ne font plus partie
                     * de la pile qui defile. Quel que soit le nombre d'articles de la prevente,
                     * ils restent a leur place et visibles. Amarres ICI, sur le composant que le
                     * reste du code interroge, ils continuent d'etre trouves par
                     * detailContainer.down('#recallPreventeBtn'). */
                    dockedItems: [{
                            xtype: 'container',
                            dock: 'bottom',
                            layout: 'hbox',
                            padding: '10 0 0 0',
                            items: [{
                                    xtype: 'button',
                                    text: 'Rappeler cette prévente',
                                    itemId: 'recallPreventeBtn',
                                    flex: 1,
                                    margin: '0 5 0 0',
                                    disabled: true,
                                    handler: function () {
                                        me.recallSelectedPrevente();
                                    }
                                }, {
                                    xtype: 'button',
                                    text: 'Fermer',
                                    flex: 1,
                                    margin: '0 0 0 5',
                                    handler: function () {
                                        this.up('window').close();
                                    }
                                }]
                        }]
                }]
        };
    },

    loadAllPreventes: function () {
        const me = this;
        const searchWindow = me.getPreventeSearchWindow();
        if (searchWindow) {
            const grid = searchWindow.down('#preventeListGrid');
            grid.getStore().load({
                params: {
                    statut: 'is_Process',
                    page: 1,
                    start: 0,
                    limit: 20
                },
                callback: function (records, operation, success) {
                    if (success && records.length > 0) {
                        // Assurer l'unicité des préventes
                        const uniquePreventes = [];
                        const seenIds = new Set();

                        records.forEach(function (record) {
                            const preventeId = record.get('lgPREENREGISTREMENTID');
                            if (!seenIds.has(preventeId)) {
                                seenIds.add(preventeId);
                                uniquePreventes.push(record);
                            }
                        });

                        // Recharger le store avec les préventes uniques
                        grid.getStore().loadData(uniquePreventes);
                    }
                }
            });
        }
    },

    filterPreventes: function (query) {
        const me = this;
        const grid = me.getPreventeSearchWindow().down('#preventeListGrid');
        grid.getStore().load({
            params: {
                statut: 'is_Process',
                query: query,
                page: 1,
                start: 0,
                limit: 50 // Augmenter la limite pour mieux gérer les doublons
            },
            callback: function (records, operation, success) {
                if (success && records.length > 0) {
                    // Assurer l'unicité des préventes
                    const uniquePreventes = [];
                    const seenIds = new Set();

                    records.forEach(function (record) {
                        const preventeId = record.get('lgPREENREGISTREMENTID');
                        if (!seenIds.has(preventeId)) {
                            seenIds.add(preventeId);
                            uniquePreventes.push(record);
                        }
                    });

                    // Recharger le store avec les préventes uniques
                    grid.getStore().loadData(uniquePreventes);
                }
            }
        });
    },

    loadPreventeDetails: function (record) {
        const me = this;
        const detailContainer = me.getPreventeSearchWindow().down('#preventeDetailContainer');

        // STOCKER LES DONNÉES BRUTES DU RECORD
        me.selectedPreventeData = record.data;

        console.log('Record sélectionné:', record);
        console.log('Record data:', record.data);
        console.log('ID du record:', record.get('lgPREENREGISTREMENTID'));

        // RÉCUPÉRER L'ID CORRECTEMENT
        const preventeId = record.get('lgPREENREGISTREMENTID'); // ← Déclarer la variable ici

        // Réinitialiser les champs en attendant le chargement
        detailContainer.down('#preventeIdField').setValue('Chargement...');
        detailContainer.down('#typeField').setValue('Chargement...');
        detailContainer.down('#montantField').setValue('Chargement...');
        detailContainer.down('#articlesField').setValue('Chargement...');
        detailContainer.down('#caissierField').setValue('Chargement...');
        detailContainer.down('#heureField').setValue('Chargement...');

        // Réinitialiser les champs client/assurance
        const matriculeField = detailContainer.down('#matriculeField');
        const clientField = detailContainer.down('#clientField');
        const assuranceField = detailContainer.down('#assuranceField');
        const pourcentageField = detailContainer.down('#pourcentageField');
        const numBonField = detailContainer.down('#numBonField');
        const partClientField = detailContainer.down('#partClientField');
        const partTPField = detailContainer.down('#partTPField');

        matriculeField.setValue('');
        clientField.setValue('');
        assuranceField.setValue('');
        pourcentageField.setValue('');
        numBonField.setValue('');
        partClientField.setValue('');
        partTPField.setValue('');

        // UTILISER L'API find-one QUI FONCTIONNE
        Ext.Ajax.request({
            method: 'GET',
            url: '../api/v1/ventestats/find-one/' + preventeId, // ← Utiliser la variable déclarée
            success: function (response) {
                const result = Ext.decode(response.responseText, true);
                console.log('Réponse API find-one:', result);

                if (result && result.data) {
                    const preventeData = result.data;
                    me.selectedPreventeData = preventeData;

                    console.log('Données prévente complètes:', preventeData);
                    console.log('Articles reçus:', preventeData.items);

                    // Mettre à jour les informations générales
                    detailContainer.down('#preventeIdField').setValue(preventeData.strREF || '');
                    detailContainer.down('#typeField').setValue(
                            preventeData.typeVente?.libelle ||
                            preventeData.strTYPEVENTE ||
                            'N/A'
                            );
                    detailContainer.down('#montantField').setValue(
                            Ext.util.Format.number(preventeData.intPRICE || 0, '0,000') + ' F'
                            );

                    // Compter le nombre d'articles
                    const articleCount = preventeData.items ? preventeData.items.length : 0;
                    detailContainer.down('#articlesField').setValue(articleCount + ' article(s)');

                    detailContainer.down('#caissierField').setValue(
                            preventeData.caissier?.fullName ||
                            preventeData.user?.fullName ||
                            preventeData.vendeur?.fullName ||
                            ''
                            );

                    detailContainer.down('#heureField').setValue(preventeData.dtUPDATED || '');

                    // UTILISER VOTRE FONCTION QUI FONCTIONNE POUR LES DONNÉES CLIENT/ASSURANCE
                    me.updateClientAssuranceInfo(preventeData, detailContainer);

                    // CHARGEMENT DES ARTICLES
                    const articlesGrid = detailContainer.down('#articlesGrid');
                    if (preventeData.items && preventeData.items.length > 0) {
                        console.log('Articles à charger:', preventeData.items);

                        const articlesData = preventeData.items.map(item => {
                            const produit = item.produit || {};
                            return {
                                intCIP: produit.intCIP ? produit.intCIP.trim() : '',
                                strDESCRIPTION: produit.strDESCRIPTION || produit.strNAME || '',
                                intPRICEUNITAIR: item.intPRICEUNITAIR || 0,
                                intQUANTITY: item.intQUANTITY || 0,
                                intPRICE: item.intPRICE || 0,
                                produit: produit
                            };
                        });

                        console.log('Articles formatés pour la grille:', articlesData);
                        articlesGrid.getStore().loadData(articlesData);
                    } else {
                        console.log('Aucun article trouvé');
                        articlesGrid.getStore().removeAll();
                    }

                    // Activer le bouton rappeler
                    detailContainer.down('#recallPreventeBtn').enable();
                } else {
                    Ext.Msg.alert('Erreur', 'Aucune donnée valide dans la réponse de l\'API.');
                }
            },
            failure: function (response) {
                console.error('Erreur API:', response);
                Ext.Msg.alert('Erreur', 'Impossible de charger les détails de la prévente. Statut: ' + response.status);
            }
        });
    },

// FONCTION AVEC LOGS DÉTAILLÉS POUR DIAGNOSTIQUER
    updateClientAssuranceInfo: function (preventeData, detailContainer) {
        const me = this;

        const matriculeField = detailContainer.down('#matriculeField');
        const clientField = detailContainer.down('#clientField');
        const assuranceField = detailContainer.down('#assuranceField');
        const pourcentageField = detailContainer.down('#pourcentageField');
        const numBonField = detailContainer.down('#numBonField');
        const partClientField = detailContainer.down('#partClientField');
        const partTPField = detailContainer.down('#partTPField');

        console.log('=== DÉBUT updateClientAssuranceInfo ===');
        console.log('Type de vente:', preventeData.strTYPEVENTE, 'ID:', preventeData.lgTYPEVENTEID);
        console.log('Client présent:', !!preventeData.client);
        console.log('Assurances présentes:', preventeData.assurances ? preventeData.assurances.length : 0);

        // Vérifier que les champs existent avant de les utiliser
        if (!matriculeField || !clientField) {
            console.log('Champs manquants - matriculeField:', !!matriculeField, 'clientField:', !!clientField);
            return;
        }

        // Vente assurance (VO) - Type 2
        if (preventeData.strTYPEVENTE === 'VO' || preventeData.lgTYPEVENTEID === '2') {
            console.log('Type VO détecté');

            if (preventeData.client) {
                matriculeField.setValue(preventeData.client.strNUMEROSECURITESOCIAL || '');
                clientField.setValue(preventeData.client.fullName || '');

                // RECHERCHE DÉTAILLÉE DES DONNÉES ASSURANCE
                let tauxPourcentage = 0;
                let nomAssurance = '';
                let numeroBon = '';
                let partTP = 0;

                console.log('=== RECHERCHE ASSURANCE DÉTAILLÉE ===');

                // 1. Chercher dans assurances[0] (NOUVELLE SOURCE)
                if (preventeData.assurances && preventeData.assurances.length > 0) {
                    const assuranceInfo = preventeData.assurances[0];
                    console.log('Données assurances[0] COMPLÈTES:', assuranceInfo);
                    console.log('Structure tiersPayant:', assuranceInfo.tiersPayant);
                    console.log('intPERCENT:', assuranceInfo.intPERCENT);
                    console.log('strREFBON:', assuranceInfo.strREFBON);
                    console.log('intPRICE:', assuranceInfo.intPRICE);

                    // EXTRACTION AVEC FALLBACKS
                    nomAssurance = assuranceInfo.tiersPayant ?
                            (assuranceInfo.tiersPayant.strFULLNAME || assuranceInfo.tiersPayant.strNAME || '') : '';
                    tauxPourcentage = assuranceInfo.intPERCENT || assuranceInfo.taux || 0;
                    numeroBon = assuranceInfo.strREFBON || preventeData.strREFBON || '';
                    partTP = assuranceInfo.intPRICE || 0;

                    console.log('Résultats extraction:');
                    console.log('- Nom Assurance:', nomAssurance);
                    console.log('- Taux:', tauxPourcentage);
                    console.log('- Numéro Bon:', numeroBon);
                    console.log('- Part TP:', partTP);
                } else {
                    console.log('Aucune donnée dans assurances');
                }

                // 2. Fallback sur preenregistrementstp
                if ((!nomAssurance || tauxPourcentage === 0) && preventeData.client.preenregistrementstp && preventeData.client.preenregistrementstp.length > 0) {
                    const assuranceInfo = preventeData.client.preenregistrementstp[0];
                    console.log('Fallback sur preenregistrementstp:', assuranceInfo);

                    if (!nomAssurance)
                        nomAssurance = assuranceInfo.tpFullName || '';
                    if (tauxPourcentage === 0)
                        tauxPourcentage = assuranceInfo.taux || 0;
                    if (!numeroBon)
                        numeroBon = assuranceInfo.numBon || '';
                    if (partTP === 0)
                        partTP = assuranceInfo.tpnet || 0;

                    console.log('Résultats après fallback:');
                    console.log('- Nom Assurance:', nomAssurance);
                    console.log('- Taux:', tauxPourcentage);
                    console.log('- Numéro Bon:', numeroBon);
                    console.log('- Part TP:', partTP);
                }

                console.log('=== FIN RECHERCHE ASSURANCE ===');

                // AFFICHAGE FINAL
                console.log('Valeurs à afficher:');
                console.log('- Assurance:', nomAssurance);
                console.log('- Pourcentage:', tauxPourcentage);
                console.log('- Numéro Bon:', numeroBon);
                console.log('- Part Client:', preventeData.intCUSTPART);
                console.log('- Part TP:', partTP);

                if (assuranceField && pourcentageField && numBonField && partClientField && partTPField) {
                    assuranceField.setValue(nomAssurance);
                    pourcentageField.setValue(tauxPourcentage > 0 ? tauxPourcentage + '%' : '0%');
                    numBonField.setValue(numeroBon);
                    partClientField.setValue(Ext.util.Format.number(preventeData.intCUSTPART || 0, '0,000') + ' F');
                    partTPField.setValue(Ext.util.Format.number(partTP || 0, '0,000') + ' F');

                    console.log('Champs mis à jour avec succès');
                } else {
                    console.log('Champs manquants:', {
                        assuranceField: !!assuranceField,
                        pourcentageField: !!pourcentageField,
                        numBonField: !!numBonField,
                        partClientField: !!partClientField,
                        partTPField: !!partTPField
                    });
                }
            } else {
                console.log('Aucun client trouvé');
            }
        }
        // Vente carnet (Type 3) - Part TP = Montant total
        else if (preventeData.lgTYPEVENTEID === '3') {
            console.log('Type CARNET détecté - Part TP = Montant total');

            if (preventeData.client) {
                matriculeField.setValue(preventeData.client.strNUMEROSECURITESOCIAL || '');
                clientField.setValue(preventeData.client.fullName || '');

                // RECHERCHE DES DONNÉES ASSURANCE POUR CARNET
                let tauxPourcentage = 0;
                let nomAssurance = '';
                let numeroBon = '';
                let partTP = preventeData.intPRICE || 0; // Part TP = Montant total pour carnet

                console.log('=== RECHERCHE ASSURANCE CARNET ===');

                // Chercher dans différentes sources
                if (preventeData.assurances && preventeData.assurances.length > 0) {
                    const assuranceInfo = preventeData.assurances[0];
                    nomAssurance = assuranceInfo.tiersPayant ?
                            (assuranceInfo.tiersPayant.strFULLNAME || assuranceInfo.tiersPayant.strNAME || '') : '';
                    tauxPourcentage = assuranceInfo.intPERCENT || assuranceInfo.taux || 0;
                    numeroBon = assuranceInfo.strREFBON || preventeData.strREFBON || '';
                } else if (preventeData.client && preventeData.client.preenregistrementstp && preventeData.client.preenregistrementstp.length > 0) {
                    const assuranceInfo = preventeData.client.preenregistrementstp[0];
                    nomAssurance = assuranceInfo.tpFullName || '';
                    tauxPourcentage = assuranceInfo.taux || 0;
                    numeroBon = assuranceInfo.numBon || '';
                }

                console.log('Résultats carnet:');
                console.log('- Nom Assurance:', nomAssurance);
                console.log('- Taux:', tauxPourcentage);
                console.log('- Numéro Bon:', numeroBon);
                console.log('- Part TP (montant total):', partTP);

                // AFFICHAGE FINAL POUR CARNET
                if (assuranceField && pourcentageField && numBonField && partClientField && partTPField) {
                    assuranceField.setValue(nomAssurance);
                    pourcentageField.setValue(tauxPourcentage > 0 ? tauxPourcentage + '%' : '100%');
                    numBonField.setValue(numeroBon);
                    partClientField.setValue('0 F'); // Part client = 0 pour carnet
                    partTPField.setValue(Ext.util.Format.number(partTP, '0,000') + ' F');

                    console.log('Champs carnet mis à jour avec succès');
                }
            }
        }
        // Vente au comptant (VNO) avec client - Type 1
        else if (preventeData.client && matriculeField && clientField) {
            console.log('Type VNO détecté');
            matriculeField.setValue(preventeData.client.strNUMEROSECURITESOCIAL || '');
            clientField.setValue(preventeData.client.fullName || '');

            // Vider les champs assurance pour les ventes VNO
            if (assuranceField && pourcentageField && numBonField && partClientField && partTPField) {
                assuranceField.setValue('');
                pourcentageField.setValue('');
                numBonField.setValue('');
                partClientField.setValue('');
                partTPField.setValue('');
            }
        }

        console.log('=== FIN updateClientAssuranceInfo ===');
    },
// FONCTION POUR AFFICHER LES DÉTAILS (séparée pour réutilisation)
    displayPreventeDetails: function (preventeData, detailContainer, fields, apiName) {
        const me = this;

        console.log(`Affichage des détails avec l'API: ${apiName}`, preventeData);

        me.selectedPreventeData = preventeData;

        // Mettre à jour les informations générales
        detailContainer.down('#preventeIdField').setValue(preventeData.strREF || '');
        detailContainer.down('#typeField').setValue(
                preventeData.typeVente?.libelle ||
                preventeData.strTYPEVENTENAME ||
                preventeData.strTYPEVENTE ||
                'N/A'
                );
        detailContainer.down('#montantField').setValue(
                Ext.util.Format.number(preventeData.intPRICE || 0, '0,000') + ' F'
                );

        // RECHERCHER LES ARTICLES DANS DIFFÉRENTES PROPRIÉTÉS
        let articles = [];
        const possibleArticleProperties = ['items', 'articles', 'produits', 'lignes', 'preEnregistrementDetails'];

        for (let prop of possibleArticleProperties) {
            if (preventeData[prop] && Array.isArray(preventeData[prop]) && preventeData[prop].length > 0) {
                articles = preventeData[prop];
                console.log(`Articles trouvés dans "${prop}":`, articles);
                break;
            }
        }

        // Compter le nombre d'articles
        const articleCount = articles.length;
        detailContainer.down('#articlesField').setValue(articleCount + ' article(s)');

        detailContainer.down('#caissierField').setValue(
                preventeData.userCaissierName ||
                preventeData.caissier?.fullName ||
                preventeData.user?.fullName ||
                preventeData.vendeur?.fullName ||
                ''
                );

        detailContainer.down('#heureField').setValue(preventeData.dtUPDATED || '');

        // GESTION DES DONNÉES ASSURANCE
        me.populateAssuranceData(preventeData, fields);

        // CHARGEMENT DES ARTICLES
        const articlesGrid = detailContainer.down('#articlesGrid');
        if (articles.length > 0) {
            console.log('Articles à charger:', articles);

            // Préparer les données selon la structure trouvée
            const articlesData = articles.map(item => {
                const produit = item.produit || {};
                return {
                    // Code CIP
                    intCIP: produit.intCIP ? produit.intCIP.trim() : (item.intCIP || ''),
                    // Description
                    strDESCRIPTION: produit.strDESCRIPTION || produit.strNAME || item.strDESCRIPTION || '',
                    // Prix unitaire
                    intPRICEUNITAIR: item.intPRICEUNITAIR || item.prixUnitaire || 0,
                    // Quantité
                    intQUANTITY: item.intQUANTITY || item.quantite || 0,
                    // Prix total
                    intPRICE: item.intPRICE || item.montant || 0,
                    // Garder l'objet produit
                    produit: produit
                };
            });

            console.log('Articles formatés:', articlesData);
            articlesGrid.getStore().loadData(articlesData);
        } else {
            console.log('Aucun article trouvé dans les données');
            articlesGrid.getStore().removeAll();
        }

        // Activer le bouton rappeler
        detailContainer.down('#recallPreventeBtn').enable();
    },

// FONCTION POUR GÉRER LES DONNÉES ASSURANCE
    populateAssuranceData: function (preventeData, fields) {
        const me = this;
        const {
            matriculeField,
            clientField,
            assuranceField,
            pourcentageField,
            numBonField,
            partClientField,
            partTPField
        } = fields;

        // Vérifier si c'est une vente avec assurance
        const isAssuranceVente = preventeData.strTYPEVENTE === 'VO' ||
                preventeData.lgTYPEVENTEID === '2' ||
                preventeData.lgTYPEVENTEID === '3' ||
                (preventeData.typeVente && preventeData.typeVente.libelle &&
                        preventeData.typeVente.libelle.includes('ASSURANCE'));

        if (!isAssuranceVente) {
            console.log('Vente non-assurance détectée');
            // Pour les ventes non-assurance, vider les champs spécifiques
            assuranceField.setValue('');
            pourcentageField.setValue('');
            numBonField.setValue('');
            partClientField.setValue('');
            partTPField.setValue('');
            return;
        }

        console.log('Vente assurance détectée, recherche des données...');

        // RECHERCHE DES DONNÉES CLIENT
        if (preventeData.client) {
            matriculeField.setValue(preventeData.client.strNUMEROSECURITESOCIAL || '');
            clientField.setValue(preventeData.client.fullName || '');
        } else {
            matriculeField.setValue('');
            clientField.setValue('');
        }

        // RECHERCHE DES DONNÉES ASSURANCE
        let tauxPourcentage = 0;
        let nomAssurance = '';
        let numeroBon = '';
        let partClient = preventeData.intCUSTPART || 0;
        let partTP = (preventeData.intPRICE || 0) - partClient;

        // Chercher dans différentes sources
        if (preventeData.assurances && preventeData.assurances.length > 0) {
            const assuranceInfo = preventeData.assurances[0];
            nomAssurance = assuranceInfo.nom || assuranceInfo.tpFullName || '';
            tauxPourcentage = assuranceInfo.taux || assuranceInfo.intPOURCENTAGE || 0;
            numeroBon = assuranceInfo.numBon || '';
        } else if (preventeData.tierspayants && preventeData.tierspayants.length > 0) {
            const assuranceInfo = preventeData.tierspayants[0];
            nomAssurance = assuranceInfo.tpFullName || '';
            tauxPourcentage = assuranceInfo.taux || 0;
            numeroBon = assuranceInfo.numBon || '';
        } else if (preventeData.client && preventeData.client.tiersPayants && preventeData.client.tiersPayants.length > 0) {
            const assuranceInfo = preventeData.client.tiersPayants[0];
            nomAssurance = assuranceInfo.tpFullName || '';
            tauxPourcentage = assuranceInfo.taux || (preventeData.client.intPOURCENTAGE || 0);
            numeroBon = preventeData.strREFBON || '';
        }

        // AFFICHAGE FINAL
        assuranceField.setValue(nomAssurance);
        pourcentageField.setValue(tauxPourcentage > 0 ? tauxPourcentage + '%' : '');
        numBonField.setValue(numeroBon);
        partClientField.setValue(partClient > 0 ? Ext.util.Format.number(partClient, '0,000') + ' F' : '');
        partTPField.setValue(partTP > 0 ? Ext.util.Format.number(partTP, '0,000') + ' F' : '');

        console.log('Données assurance affichées:', {nomAssurance, tauxPourcentage, numeroBon, partClient, partTP});
    },

// Fallback avec les données de base
    updateWithBasicData: function (record, detailContainer) {
        const preventeData = record.data;

        detailContainer.down('#preventeIdField').setValue(preventeData.strREF || '');
        detailContainer.down('#typeField').setValue(preventeData.strTYPEVENTENAME || 'N/A');
        detailContainer.down('#montantField').setValue(Ext.util.Format.number(preventeData.intPRICE || 0, '0,000') + ' F');
        detailContainer.down('#articlesField').setValue('0 article(s)');
        detailContainer.down('#caissierField').setValue(preventeData.userFullName || '');
        detailContainer.down('#heureField').setValue((preventeData.dtUPDATED || '') + (preventeData.heure ? ' ' + preventeData.heure : ''));

        // Vider la grille d'articles
        detailContainer.down('#articlesGrid').getStore().removeAll();
        detailContainer.down('#recallPreventeBtn').enable();
    },

// Fonction pour mettre à jour l'interface avec les données COMPLÈTES de find-one
    updatePreventeDetails: function (preventeData, detailContainer) {
        const me = this;

        console.log('Mise à jour interface avec données find-one:', preventeData);

        // Mettre à jour les informations générales
        detailContainer.down('#preventeIdField').setValue(preventeData.strREF || 'N/A');
        detailContainer.down('#typeField').setValue(preventeData.strTYPEVENTE || preventeData.typeVente?.libelle || 'N/A');
        detailContainer.down('#montantField').setValue(Ext.util.Format.number(preventeData.intPRICE || 0, '0,000') + ' F');

        // Compter les articles - IMPORTANT: les articles sont dans preventeData.items
        const articleCount = preventeData.items ? preventeData.items.length : 0;
        detailContainer.down('#articlesField').setValue(articleCount + ' article(s)');

        detailContainer.down('#caissierField').setValue(
                preventeData.caissier?.fullName ||
                preventeData.user?.fullName ||
                preventeData.userFullName ||
                'N/A'
                );

        detailContainer.down('#heureField').setValue(preventeData.dtUPDATED || '');

        // Remplir les informations client/assurance
        me.updateClientAssuranceInfo(preventeData, detailContainer);

        // CHARGER LES ARTICLES DANS LA GRILLE - CORRECTION ICI
        const articlesGrid = detailContainer.down('#articlesGrid');
        if (preventeData.items && preventeData.items.length > 0) {
            console.log('Articles trouvés dans find-one:', preventeData.items);
            articlesGrid.getStore().loadData(preventeData.items);
        } else {
            console.log('Aucun article dans find-one');
            articlesGrid.getStore().removeAll();
        }

        // Activer le bouton rappeler
        detailContainer.down('#recallPreventeBtn').enable();
    },

// Nouvelle fonction pour essayer l'API find-one
    tryFindOneAPI: function (preventeId, detailContainer) {
        const me = this;

        console.log('Essai API find-one pour:', preventeId);

        Ext.Ajax.request({
            method: 'GET',
            url: '../api/v1/ventestats/find-one/' + preventeId,
            success: function (response) {
                try {
                    const result = Ext.decode(response.responseText, true);
                    console.log('Réponse API find-one:', result);

                    if (result.success && result.data) {
                        me.selectedPreventeData = result.data;
                        me.updatePreventeDetails(result.data, detailContainer);
                    } else {
                        Ext.Msg.alert('Erreur', 'Aucune donnée trouvée pour cette prévente');
                    }
                } catch (e) {
                    console.error('Erreur parsing JSON find-one:', e);
                    Ext.Msg.alert('Erreur', 'Impossible de charger les détails de la prévente');
                }
            },
            failure: function (response) {
                console.error('Erreur API find-one:', response);
                Ext.Msg.alert('Erreur', 'Impossible de se connecter au serveur');
            }
        });
    },

// Fonction pour mettre à jour l'interface avec les données
    updatePreventeDetails: function (preventeData, detailContainer) {
        const me = this;

        console.log('Mise à jour interface avec:', preventeData);

        // Mettre à jour les informations générales
        detailContainer.down('#preventeIdField').setValue(preventeData.strREF || 'N/A');
        detailContainer.down('#typeField').setValue(preventeData.strTYPEVENTENAME || preventeData.strTYPEVENTE || 'N/A');
        detailContainer.down('#montantField').setValue(Ext.util.Format.number(preventeData.intPRICE || 0, '0,000') + ' F');

        // Compter les articles
        const articleCount = preventeData.items ? preventeData.items.length : 0;
        detailContainer.down('#articlesField').setValue(articleCount + ' article(s)');

        detailContainer.down('#caissierField').setValue(
                preventeData.userCaissierName ||
                preventeData.caissier?.fullName ||
                preventeData.user?.fullName ||
                preventeData.userFullName ||
                'N/A'
                );

        detailContainer.down('#heureField').setValue(
                (preventeData.dtUPDATED || '') +
                (preventeData.heure ? ' ' + preventeData.heure : '')
                );

        // Remplir les informations client/assurance
        me.updateClientAssuranceInfo(preventeData, detailContainer);

        // Charger les articles dans la grille
        const articlesGrid = detailContainer.down('#articlesGrid');
        if (preventeData.items && preventeData.items.length > 0) {
            console.log('Chargement des articles:', preventeData.items);
            articlesGrid.getStore().loadData(preventeData.items);
        } else {
            console.log('Aucun article à charger');
            articlesGrid.getStore().removeAll();
        }

        // Activer le bouton rappeler
        detailContainer.down('#recallPreventeBtn').enable();
    },

// FONCTION AVEC LOGS DÉTAILLÉS POUR DIAGNOSTIQUER
    updateClientAssuranceInfo: function (preventeData, detailContainer) {
        const me = this;

        const matriculeField = detailContainer.down('#matriculeField');
        const clientField = detailContainer.down('#clientField');
        const assuranceField = detailContainer.down('#assuranceField');
        const pourcentageField = detailContainer.down('#pourcentageField');
        const numBonField = detailContainer.down('#numBonField');
        const partClientField = detailContainer.down('#partClientField');
        const partTPField = detailContainer.down('#partTPField');

        console.log('=== DÉBUT updateClientAssuranceInfo ===');
        console.log('Type de vente:', preventeData.strTYPEVENTE, 'ID:', preventeData.lgTYPEVENTEID);
        console.log('Montant total:', preventeData.intPRICE);
        console.log('Client présent:', !!preventeData.client);
        console.log('Assurances présentes:', preventeData.assurances ? preventeData.assurances.length : 0);
        console.log('Tiers payants présents:', preventeData.tierspayants ? preventeData.tierspayants.length : 0);

        // Vérifier que les champs existent avant de les utiliser
        if (!matriculeField || !clientField) {
            console.log('Champs manquants - matriculeField:', !!matriculeField, 'clientField:', !!clientField);
            return;
        }

        // DÉTECTION DU TYPE DE VENTE - PRIORITÉ À lgTYPEVENTEID
        const typeVenteId = preventeData.lgTYPEVENTEID;
        const typeVenteStr = preventeData.strTYPEVENTE;
        const isCarnet = typeVenteId === '3' || typeVenteStr === 'CARNET';
        const isVO = typeVenteId === '2' || typeVenteStr === 'VO';
        const isVNO = typeVenteId === '1' || typeVenteStr === 'VNO';

        console.log('Détection type:', {typeVenteId, typeVenteStr, isCarnet, isVO, isVNO});

        // Vente carnet (Type 3) - Part TP = Montant total
        if (isCarnet) {
            console.log('Type CARNET détecté - Part TP = Montant total');

            if (preventeData.client) {
                matriculeField.setValue(preventeData.client.strNUMEROSECURITESOCIAL || '');
                clientField.setValue(preventeData.client.fullName || '');

                // POUR CARNET : Part TP = Montant total, Part Client = 0
                const montantTotal = preventeData.intPRICE || 0;
                const partTP = montantTotal; // Part TP = Montant total
                const partClient = 0; // Part client = 0

                // RECHERCHE DES INFORMATIONS ASSURANCE POUR CARNET
                let tauxPourcentage = 100; // Par défaut 100% pour carnet
                let nomAssurance = '';
                let numeroBon = '';

                console.log('=== RECHERCHE ASSURANCE CARNET ===');

                // Chercher dans différentes sources pour le nom de l'assurance
                if (preventeData.assurances && preventeData.assurances.length > 0) {
                    const assuranceInfo = preventeData.assurances[0];
                    nomAssurance = assuranceInfo.tiersPayant ?
                            (assuranceInfo.tiersPayant.strFULLNAME || assuranceInfo.tiersPayant.strNAME || '') :
                            (assuranceInfo.nom || '');
                    tauxPourcentage = assuranceInfo.intPERCENT || assuranceInfo.taux || 100;
                    numeroBon = assuranceInfo.strREFBON || preventeData.strREFBON || '';
                    console.log('Données trouvées dans assurances:', assuranceInfo);
                } else if (preventeData.tierspayants && preventeData.tierspayants.length > 0) {
                    const assuranceInfo = preventeData.tierspayants[0];
                    nomAssurance = assuranceInfo.tpFullName || assuranceInfo.nom || '';
                    tauxPourcentage = assuranceInfo.taux || 100;
                    numeroBon = assuranceInfo.numBon || '';
                    console.log('Données trouvées dans tierspayants:', assuranceInfo);
                } else if (preventeData.client && preventeData.client.tiersPayants && preventeData.client.tiersPayants.length > 0) {
                    const assuranceInfo = preventeData.client.tiersPayants[0];
                    nomAssurance = assuranceInfo.tpFullName || '';
                    tauxPourcentage = assuranceInfo.taux || (preventeData.client.intPOURCENTAGE || 100);
                    numeroBon = preventeData.strREFBON || '';
                    console.log('Données trouvées dans client.tiersPayants:', assuranceInfo);
                } else {
                    // Fallback : utiliser le nom du client comme assurance pour carnet
                    nomAssurance = preventeData.client.fullName || 'CARNET CLIENT';
                    console.log('Utilisation du nom client comme assurance');
                }

                console.log('Résultats carnet:');
                console.log('- Montant total:', montantTotal);
                console.log('- Nom Assurance:', nomAssurance);
                console.log('- Taux:', tauxPourcentage);
                console.log('- Numéro Bon:', numeroBon);
                console.log('- Part TP (montant total):', partTP);
                console.log('- Part Client:', partClient);

                // AFFICHAGE FINAL POUR CARNET
                if (assuranceField && pourcentageField && numBonField && partClientField && partTPField) {
                    assuranceField.setValue(nomAssurance);
                    pourcentageField.setValue(tauxPourcentage + '%');
                    numBonField.setValue(numeroBon);
                    partClientField.setValue(Ext.util.Format.number(partClient, '0,000') + ' F');
                    partTPField.setValue(Ext.util.Format.number(partTP, '0,000') + ' F');

                    console.log('Champs carnet mis à jour avec succès');
                }
            }
        }
        // Vente assurance (VO) - Type 2
        else if (isVO) {
            console.log('Type VO détecté');

            if (preventeData.client) {
                matriculeField.setValue(preventeData.client.strNUMEROSECURITESOCIAL || '');
                clientField.setValue(preventeData.client.fullName || '');

                // RECHERCHE DÉTAILLÉE DES DONNÉES ASSURANCE
                let tauxPourcentage = 0;
                let nomAssurance = '';
                let numeroBon = '';
                let partTP = 0;

                console.log('=== RECHERCHE ASSURANCE DÉTAILLÉE ===');

                // 1. Chercher dans assurances[0] (NOUVELLE SOURCE)
                if (preventeData.assurances && preventeData.assurances.length > 0) {
                    const assuranceInfo = preventeData.assurances[0];
                    console.log('Données assurances[0] COMPLÈTES:', assuranceInfo);

                    // EXTRACTION AVEC FALLBACKS
                    nomAssurance = assuranceInfo.tiersPayant ?
                            (assuranceInfo.tiersPayant.strFULLNAME || assuranceInfo.tiersPayant.strNAME || '') : '';
                    tauxPourcentage = assuranceInfo.intPERCENT || assuranceInfo.taux || 0;
                    numeroBon = assuranceInfo.strREFBON || preventeData.strREFBON || '';

                    // CORRECTION : Si intPRICE = 0, utiliser le calcul basé sur le pourcentage
                    if (assuranceInfo.intPRICE === 0 && tauxPourcentage > 0) {
                        partTP = Math.round((preventeData.intPRICE || 0) * (tauxPourcentage / 100));
                    } else {
                        partTP = assuranceInfo.intPRICE || 0;
                    }

                    console.log('Résultats extraction:');
                    console.log('- Nom Assurance:', nomAssurance);
                    console.log('- Taux:', tauxPourcentage);
                    console.log('- Numéro Bon:', numeroBon);
                    console.log('- Part TP (calculée):', partTP);
                } else {
                    console.log('Aucune donnée dans assurances');
                }

                // 2. Fallback sur preenregistrementstp
                if ((!nomAssurance || tauxPourcentage === 0) && preventeData.client.preenregistrementstp && preventeData.client.preenregistrementstp.length > 0) {
                    const assuranceInfo = preventeData.client.preenregistrementstp[0];
                    console.log('Fallback sur preenregistrementstp:', assuranceInfo);

                    if (!nomAssurance)
                        nomAssurance = assuranceInfo.tpFullName || '';
                    if (tauxPourcentage === 0)
                        tauxPourcentage = assuranceInfo.taux || 0;
                    if (!numeroBon)
                        numeroBon = assuranceInfo.numBon || '';
                    if (partTP === 0)
                        partTP = assuranceInfo.tpnet || 0;

                    console.log('Résultats après fallback:');
                    console.log('- Nom Assurance:', nomAssurance);
                    console.log('- Taux:', tauxPourcentage);
                    console.log('- Numéro Bon:', numeroBon);
                    console.log('- Part TP:', partTP);
                }

                console.log('=== FIN RECHERCHE ASSURANCE ===');

                // AFFICHAGE FINAL
                if (assuranceField && pourcentageField && numBonField && partClientField && partTPField) {
                    assuranceField.setValue(nomAssurance);
                    pourcentageField.setValue(tauxPourcentage > 0 ? tauxPourcentage + '%' : '0%');
                    numBonField.setValue(numeroBon);
                    partClientField.setValue(Ext.util.Format.number(preventeData.intCUSTPART || 0, '0,000') + ' F');
                    partTPField.setValue(Ext.util.Format.number(partTP || 0, '0,000') + ' F');
                }
            }
        }
        // Vente au comptant (VNO) avec client - Type 1
        else if (isVNO && preventeData.client && matriculeField && clientField) {
            console.log('Type VNO détecté');
            matriculeField.setValue(preventeData.client.strNUMEROSECURITESOCIAL || '');
            clientField.setValue(preventeData.client.fullName || '');

            // Vider les champs assurance pour les ventes VNO
            if (assuranceField && pourcentageField && numBonField && partClientField && partTPField) {
                assuranceField.setValue('');
                pourcentageField.setValue('');
                numBonField.setValue('');
                partClientField.setValue('');
                partTPField.setValue('');
            }
        }
        // Aucun client trouvé
        else {
            console.log('Aucun client trouvé pour cette prévente');
            // Vider tous les champs
            if (matriculeField)
                matriculeField.setValue('');
            if (clientField)
                clientField.setValue('');
            if (assuranceField)
                assuranceField.setValue('');
            if (pourcentageField)
                pourcentageField.setValue('');
            if (numBonField)
                numBonField.setValue('');
            if (partClientField)
                partClientField.setValue('');
            if (partTPField)
                partTPField.setValue('');
        }

        console.log('=== FIN updateClientAssuranceInfo ===');
    },

    recallSelectedPrevente: function () {
        const me = this;

        console.log('Données de la prévente sélectionnée:', me.selectedPreventeData);

        if (!me.selectedPreventeData) {
            Ext.Msg.alert('Erreur', 'Aucune prévente sélectionnée.');
            return;
        }

        // Récupérer l'ID depuis différentes sources possibles
        const preventeId = me.selectedPreventeData.lgPREENREGISTREMENTID ||
                me.selectedPreventeData.id ||
                (me.selectedPreventeData.data && me.selectedPreventeData.data.lgPREENREGISTREMENTID);

        console.log('ID récupéré:', preventeId);

        if (!preventeId) {
            // Essayer de récupérer depuis la grille sélectionnée
            const searchWindow = Ext.ComponentQuery.query('window[title="RÉSULTATS DE RECHERCHE DES PRÉVENTES"]')[0];
            if (searchWindow) {
                const grid = searchWindow.down('#preventeListGrid');
                const selected = grid.getSelectionModel().getSelection();
                if (selected.length > 0) {
                    const gridPreventeId = selected[0].get('lgPREENREGISTREMENTID');
                    console.log('ID récupéré depuis la grille:', gridPreventeId);

                    if (gridPreventeId) {
                        // Fermer la fenêtre et charger la prévente
                        searchWindow.close();
                        me.loadExistantSale(gridPreventeId);
                        //Ext.Msg.alert('Succès', 'Prévente rappelée avec succès.');
                        return;
                    }
                }
            }

            Ext.Msg.alert('Erreur', 'ID de prévente invalide. Impossible de rappeler cette prévente.');
            return;
        }

        // Fermer la fenêtre de recherche
        const searchWindow = Ext.ComponentQuery.query('window[title="RÉSULTATS DE RECHERCHE DES PRÉVENTES"]')[0];
        if (searchWindow) {
            searchWindow.close();
        }

        // Charger la prévente dans l'interface principale
        me.loadExistantSale(preventeId);

        //Ext.Msg.alert('Succès', 'Prévente rappelée avec succès.');
    },

    getPreventeSearchWindow: function () {
        return Ext.ComponentQuery.query('window[title="RÉSULTATS DE RECHERCHE DES PRÉVENTES"]')[0];
    }

    ,
    /**
     * MessageBox YES/NO prioritaire :
     * - Empêche la saisie en arrière-plan (ENTER ne déclenche plus le champ produit/qté)
     * - Focus par défaut sur "Oui" (ENTER => Oui)
     * - Désactive temporairement des composants (combo produit, champ qté, etc.)
     */
    showYesNoPriority: function (cfg, toDisable) {
        var me = this;

        // couper le focus clavier derrière
        try {
            if (document && document.activeElement) {
                document.activeElement.blur();
            }
        } catch (e) {
        }

        // désactiver temporairement composants
        var comps = Ext.isArray(toDisable) ? toDisable : (toDisable ? [toDisable] : []);
        Ext.Array.each(comps, function (c) {
            if (c && c.setDisabled) {
                c.setDisabled(true);
            }
        });

        // sécuriser : modal + focus sur YES
        cfg = cfg || {};
        cfg.modal = true;
        cfg.defaultFocus = cfg.defaultFocus || 'yes';
        cfg.buttons = cfg.buttons || Ext.MessageBox.YESNO;

        // wrapper fn pour réactiver
        var userFn = cfg.fn;
        cfg.fn = function (btn) {
            Ext.Array.each(comps, function (c) {
                if (c && c.setDisabled) {
                    c.setDisabled(false);
                }
            });
            if (Ext.isFunction(userFn)) {
                userFn(btn);
            }
        };

        // listeners show/hide : focus + keymap ENTER bloquant arrière-plan
        cfg.listeners = cfg.listeners || {};
        var prevShow = cfg.listeners.show;
        cfg.listeners.show = function (mb) {
            if (Ext.isFunction(prevShow)) {
                prevShow(mb);
            }
            try {
                mb.toFront();
                mb.focus(false, 10);
                if (mb.getEl) {
                    mb.getEl().focus();
                }
            } catch (e) {
            }

            // bloque ENTER sur le body pendant la popup (évite que le champ produit capte ENTER)
            try {
                mb.__prioKeyMap = new Ext.util.KeyMap(Ext.getBody(), [{
                        key: Ext.EventObject.ENTER,
                        fn: function () {
                            return false;
                        },
                        stopEvent: true
                    }]);
            } catch (e) {
            }

            // focus forcé sur le bouton "Oui"
            Ext.defer(function () {
                try {
                    var yesBtn = mb.down && mb.down('button[itemId=yes]');
                    if (yesBtn && yesBtn.focus) {
                        yesBtn.focus(false, 10);
                    }
                } catch (e) {
                }
            }, 80);
        };

        var prevHide = cfg.listeners.hide;
        cfg.listeners.hide = function (mb) {
            if (Ext.isFunction(prevHide)) {
                prevHide(mb);
            }
            // cleanup keymap
            try {
                if (mb && mb.__prioKeyMap) {
                    mb.__prioKeyMap.destroy();
                    mb.__prioKeyMap = null;
                }
            } catch (e) {
            }
            // sécurité réactivation
            Ext.Array.each(comps, function (c) {
                if (c && c.setDisabled) {
                    c.setDisabled(false);
                }
            });
        };

        Ext.MessageBox.show(cfg);
    }

}
);