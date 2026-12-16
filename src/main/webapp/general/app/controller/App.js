/* global Ext, boxWaitingProcess, lg_USER_ID */

var Str_customer_name = "";
var Me_Workflow;

//set months of year
var month = new Array(), today = new Date(), currentMonth = today.getMonth();
month[0] = "Janvier";
month[1] = "F&eacute;vrier";
month[2] = "Mars";
month[3] = "Avril";
month[4] = "Mai";
month[5] = "Juin";
month[6] = "Juillet";
month[7] = "Ao&ucirc;t";
month[8] = "Septembre";
month[9] = "Octobre";
month[10] = "Novembre";
month[11] = "Decembre";
//end set months of year

Ext.define('testextjs.controller.App', {
    extend: 'Ext.app.Controller',
    requires: [
        'testextjs.view.*',
        'testextjs.model.Utilisateur',
        'testextjs.view.sm_user.notification.NotificationManager',
        'Ext.window.Window'
    ],
    stores: [
        //'Companies',
        //'Restaurants',
        'Files',
//        'States',
//        'BigData'
    ],
    refs: [
        {
            ref: 'doventeManager',
            selector: 'doventeManager'
        },
        {
            ref: 'viewport',
            selector: 'viewport'
        },
        {
            ref: 'navigation',
            selector: 'navigation'
        },
        {
            ref: 'contentPanel',
            selector: 'contentPanel'
        },
        {
            ref: 'descriptionPanel',
            selector: 'descriptionPanel'
        },
        {
            ref: 'codePreview',
            selector: 'codePreview'
        }
    ],
    exampleRe: /^\s*\/\/\s*(\<\/?example>)\s*$/,
    init: function () {

        // testextjs.app.getController('App').onCheckNotification();

        //contregisterordermanager
        Me_Workflow = this;

        /* Veille de geometrie (retour du 08/09) : l'ecran ouvert suit la largeur du panneau central
           - repli du menu, fenetre redimensionnee, ascenseur - et tout ecart est trace pour le
           support. Posee UNE fois, des que le panneau central existe, quel que soit le chemin par
           lequel un ecran est ensuite ouvert. Cf. resources/js/veille-geometrie.js. */
        if (window.PrestigeGeometrie) {
            this.control({
                'contentPanel': {
                    afterrender: function (contentPanel) {
                        window.PrestigeGeometrie.surveiller(contentPanel);
                    }
                }
            });
        }



        this.control({
            'navigation': {
//                selectionchange: 'onNavSelectionChange'
            },
            'viewport': {
                afterlayout: 'afterViewportLayout'
            },
            'codePreview tool[type=maximize]': {
                click: 'onMaximizeClick'
            },
            'contentPanel': {
                resize: 'centerContent'
            },
            'tool[regionTool]': {
                click: 'onSetRegion'
            },
            afterrender: function () {
                // Ne rien charger automatiquement au démarrage.
                // L'utilisateur ouvrira lui-même le menu souhaité.
            }

        });

    },
    onSetRegion: function (tool) {
        let panel = tool.toolOwner;

        let regionMenu = panel.regionMenu || (panel.regionMenu =
                Ext.widget({
                    xtype: 'menu',
                    items: [{
                            text: 'North',
                            checked: panel.region === 'north',
                            group: 'mainregion',
                            handler: function () {
                                panel.setBorderRegion('north');
                            }
                        }, {
                            text: 'South',
                            checked: panel.region === 'south',
                            group: 'mainregion',
                            handler: function () {
                                panel.setBorderRegion('south');
                            }
                        }, {
                            text: 'East',
                            checked: panel.region === 'east',
                            group: 'mainregion',
                            handler: function () {
                                panel.setBorderRegion('east');
                            }
                        }, {
                            text: 'West',
                            checked: panel.region === 'west',
                            group: 'mainregion',
                            handler: function () {
                                panel.setBorderRegion('west');
                            }
                        }]
                }));

        regionMenu.showBy(tool.el);
    },
    afterViewportLayout: function () {
        if (!this.navigationSelected) {
            var id = location.hash.substring(1),
                    navigation = this.getNavigation(),
                    store = navigation.getStore(),
                    node;

            if (id) {
                node = store.getNodeById(id);
            } else if (store.getRootNode() && store.getRootNode().firstChild) {
                // Évite "store.getRootNode().firstChild is null" quand l'arbre
                // de menu n'a pas encore de premier nœud au chargement.
                node = store.getRootNode().firstChild.firstChild || store.getRootNode().firstChild;
            }

            if (!node) {
                return;
            }
            navigation.getSelectionModel().select(node);
            navigation.getView().focusNode(node);
            this.navigationSelected = true;
        }
    }
    ,
    /*
     * J30-5 (capitale, 30/11) : base injoignable un instant, user/account rendait 500 et l'ecran affichait le texte
     * brut de l'erreur. Le serveur rend maintenant 503 dans ce cas : on reessaie en silence toutes les 3 s, 10 fois au
     * plus (liaison coupee ou delai depasse aussi), puis on le dit en clair.
     */
    INIT_USER_ESSAIS: 10,
    INIT_USER_PAUSE_MS: 3000,
    inituserName: function (essai) {
        const me = this;
        const rang = essai || 1;
        Ext.Ajax.request({
            method: 'GET',
            headers: {'Content-Type': 'application/json'},
            url: '../api/v1/user/account',
            success: function (response) {
                const data = Ext.JSON.decode(response.responseText, true);
                const accountInfo = data.accountInfo;
                xtypeload = accountInfo.xtypeload;
                /* Retours du 06/10 : profil qui revient au tableau de bord par le bouton de l'en-tete. */
                window.PRESTIGE_RETOUR_TB = accountInfo.retourTableauBord === true;
                lg_USER_ID.setValue(accountInfo.lg_USER_ID);
                // Rattache la memorisation des colonnes a cet utilisateur : sur un poste
                // partage, la mise en page de l'un ne s'impose plus au suivant.
                if (window.PrestigeEtatColonnes) {
                    window.PrestigeEtatColonnes.rattacherUtilisateur(accountInfo.lg_USER_ID);
                }
                const fullName = ((accountInfo.str_FIRST_NAME || '') + ' ' + (accountInfo.str_LAST_NAME || '')).trim();
                // Affiche nom + role dans la carte utilisateur du header
                if (typeof prestigeSetHeaderUser === 'function') {
                    prestigeSetHeaderUser(fullName, accountInfo.str_ROLE || accountInfo.role || '');
                }
                // Memorise le nom complet pour les impressions
                try {
                    sessionStorage.setItem('connectedUserName', fullName);
                } catch (e) {
                }
            },
            failure: function (response) {
                const statut = response ? response.status : 0;
                const passager = statut === 503 || statut === 0 || statut === -1 || (response && response.timedout);
                if (passager && rang < me.INIT_USER_ESSAIS) {
                    Ext.defer(function () {
                        me.inituserName(rang + 1);
                    }, me.INIT_USER_PAUSE_MS);
                    return;
                }
                Ext.MessageBox.alert('Compte', passager
                        ? 'La base de données ne répond pas. Rechargez la page dans quelques instants.'
                        : 'Lecture de votre compte impossible (erreur ' + statut + '). Rechargez la page.');
            }
        });



    },

    /*
     * Retours du 08/10 (12) : « Commandes en cours » s'ouvre en onglets avec le suivi PharmaML (ruptures,
     * substitutions, alertes, tableau de bord), d'ou qu'on l'ouvre (menu, tableau de bord, retour d'une commande).
     */
    /*
     * Retour du 25/10 : un ecran ouvert sans titre (bouton « Retour » d'une saisie, par exemple) vidait la barre du
     * panneau central : on ne savait plus ou l'on etait. Sans titre fourni, l'ecran reprend le libelle de son menu
     * (arbre de navigation) ; s'il n'est pas un menu (le Metro, par exemple), rien ne change.
     */
    titreEcran: function (xtypes, libelle) {
        var nav, store, i, noeud;
        if (libelle && String(libelle).replace(/&nbsp;/g, '').trim()) {
            return libelle;
        }
        try {
            nav = this.getNavigation();
            store = nav && nav.getStore ? nav.getStore() : null;
            for (i = 0; store && i < xtypes.length; i++) {
                noeud = xtypes[i] ? store.getNodeById(xtypes[i]) : null;
                if (noeud && noeud.get('text')) {
                    return noeud.get('text');
                }
            }
        } catch (e) {
            // arbre pas encore charge : le titre affiche reste
        }
        // hors menu (Metro, ecrans de saisie) : comme avant
        return libelle;
    },

    ecranReel: function (xtype) {
        /* retours du 10/10 : l'etat de controle des achats s'ouvre dans son conteneur a onglets (liste + tableau de bord) */
        if (xtype === 'etatscontrolemanager' && Ext.ClassManager.getNameByAlias('widget.controleachats')) {
            return 'controleachats';
        }
        /* retours du 10/10 (point 7) : les retours fournisseur s'ouvrent dans leur conteneur (liste + tableau de bord) */
        if (xtype === 'retourfrsmanager' && Ext.ClassManager.getNameByAlias('widget.retoursfournisseur')) {
            return 'retoursfournisseur';
        }
        /* retours du 10/10 (section 13) : les rappels de traitement s'ouvrent dans leur conteneur (liste + analyse) */
        if (xtype === 'rappelshabitude' && Ext.ClassManager.getNameByAlias('widget.rappelstraitement')) {
            return 'rappelstraitement';
        }
        /* besoins du 11/10 (point 13) : le menu Produits s'ouvre dans son conteneur (liste + analyse des ventes) */
        if (xtype === 'produitsxx' && Ext.ClassManager.getNameByAlias('widget.produitsonglets')) {
            return 'produitsonglets';
        }
        /* besoins du 11/10 (point 2) : la saisie des perimes s'ouvre dans son conteneur (liste + analyse) */
        if (xtype === 'saisieperime' && Ext.ClassManager.getNameByAlias('widget.saisieperimeonglets')) {
            return 'saisieperimeonglets';
        }
        /* plan du 29/11 (point 8) : Gestion DCI s'ouvre dans son conteneur (liste + mise a jour des produits) */
        if (xtype === 'dcimanager' && Ext.ClassManager.getNameByAlias('widget.dcionglets')) {
            return 'dcionglets';
        }
        /* plan du 03/12 (point 5) : le menu Grossiste s'ouvre dans son conteneur (liste + mise a jour grossiste) */
        if (xtype === 'grossistemanager' && Ext.ClassManager.getNameByAlias('widget.grossisteonglets')) {
            return 'grossisteonglets';
        }
        /* plan du 06/11 (point 3.5) : les promotions s'ouvrent dans leur conteneur (promotions, historique, ventes, analyse) */
        if (xtype === 'promotionmanager' && Ext.ClassManager.getNameByAlias('widget.promotionsonglets')) {
            return 'promotionsonglets';
        }
        /* retours du 13/10 (point 21) : la marge sur produits vendus s'ouvre dans son conteneur (liste + analyse) */
        if (xtype === 'margeproducts' && Ext.ClassManager.getNameByAlias('widget.margeonglets')) {
            return 'margeonglets';
        }
        /* plan du 14/11 (point 3) : la liste des bons par organisme s'ouvre dans son conteneur (bons + bordereaux / suivi) */
        if (xtype === 'facturesubrogatoireother' && Ext.ClassManager.getNameByAlias('widget.bonsorganismeonglets')) {
            return 'bonsorganismeonglets';
        }
        /* retours du 10/10 (section 16) : la gestion de caisse s'ouvre dans son conteneur (liste + analyse des ecarts) */
        if (xtype === 'gestcaissemanager' && Ext.ClassManager.getNameByAlias('widget.gestioncaisseonglets')) {
            return 'gestioncaisseonglets';
        }
        return xtype === 'i_order_manager' && Ext.ClassManager.getNameByAlias('widget.commandesencours') ? 'commandesencours' : xtype;
    },

    onLoadNewComponent: function (ComponentXtype, ComponentLabel, name_ressource) {
        if (this.venteRetient(ComponentXtype, this.onLoadNewComponent, arguments)) {
            return;
        }
        ComponentLabel = this.titreEcran([ComponentXtype, this.ecranReel(ComponentXtype)], ComponentLabel);
        ComponentXtype = this.ecranReel(ComponentXtype);
        // alert(ComponentXtype);

        // Experience utilisateur (RUM) : debut de l'ouverture de l'ecran.
        if (window.PrestigeRum) {
            window.PrestigeRum.debutEcran(ComponentXtype);
        }
        // Fil d'Ariane du Centre de Support : trace l'ecran ouvert.
        if (window.__prestigeSupport) {
            window.__prestigeSupport.push('ECRAN ' + (ComponentLabel || ComponentXtype));
        }

        var text = ComponentLabel,
                xtype = ComponentXtype,
                alias = 'widget.' + xtype,
                contentPanel = this.getContentPanel(),
                themeName = Ext.themeName,
                cmp;



        contentPanel.removeAll(true);

        var className = Ext.ClassManager.getNameByAlias(alias);

        var ViewClass = Ext.ClassManager.get(className);

        if (!ViewClass) {
            /* classe non chargee (cache navigateur, fichier manquant...) :
             * message clair plutot qu'une erreur JS silencieuse */
            Ext.MessageBox.show({
                title: 'Erreur',
                width: 420,
                msg: "Impossible d'ouvrir ce menu (vue '" + xtype
                        + "' introuvable).<br/>Videz le cache du navigateur (Ctrl+F5) puis réessayez. "
                        + "Si le problème persiste, signalez le nom de ce menu.",
                buttons: Ext.MessageBox.OK,
                icon: Ext.MessageBox.ERROR
            });
            return;
        }

        // alert("139");
        var clsProto = ViewClass.prototype;
        // alert("141");
        if (clsProto.themes) {
            clsProto.themeInfo = clsProto.themes[themeName];
            if (themeName === 'gray' || themeName === 'access') {
                clsProto.themeInfo = Ext.applyIf(clsProto.themeInfo || {}, clsProto.themes.classic);
            }
        }

        cmp = new ViewClass(
                {
                    nameintern: name_ressource,
                    titre: text
                });

        // Ecrans "colles" a la barre de titre du panneau central : la liste est dans
        // resources/js/correctifs-affichage.js. A poser AVANT contentPanel.add(), car
        // l'entete de l'ecran est masquee et cela doit etre decide avant le rendu.
        if (window.PrestigeAffichage) {
            window.PrestigeAffichage.appliquerSiConcerne(cmp);
            // Meme point d'accroche pour le selecteur de periodes d'analyse : la liste des
            // ecrans concernes vit dans resources/js/selecteur-periodes.js.
            if (window.PrestigeAnalyse) {
                window.PrestigeAnalyse.appliquerSiConcerne(cmp);
            }
        }
        contentPanel.add(cmp);
        if (cmp.floating) {
            cmp.show();
        } else {
            this.centerContent();
        }

        contentPanel.setTitle(text);
        // Experience utilisateur (RUM) : fin de l'ouverture quand l'ecran et ses appels sont termines.
        if (window.PrestigeRum) {
            window.PrestigeRum.finEcranQuandCalme(xtype);
        }

        // alert("Ok dd");

        document.title = document.title.split(' - ')[0] + ' - ' + text;
        location.hash = xtype;

        this.updateDescription(clsProto);

        if (clsProto.exampleCode) {
            this.updateCodePreview(clsProto.exampleCode);
        } else {
            this.updateCodePreviewAsync(clsProto, xtype);
        }

        //  alert("Fin");

    },

    onLoadNewComponentWithDataSource: function (ComponentXtype, ComponentLabel, name_ressource, ODatatasource) {
        if (this.venteRetient(ComponentXtype, this.onLoadNewComponentWithDataSource, arguments)) {
            return;
        }
        ComponentLabel = this.titreEcran([ComponentXtype, this.ecranReel(ComponentXtype)], ComponentLabel);
        ComponentXtype = this.ecranReel(ComponentXtype);
        // Experience utilisateur (RUM) : debut de l'ouverture de l'ecran.
        if (window.PrestigeRum) {
            window.PrestigeRum.debutEcran(ComponentXtype);
        }

        var text = ComponentLabel,
                xtype = ComponentXtype,
                alias = 'widget.' + xtype,
                contentPanel = this.getContentPanel(),
                themeName = Ext.themeName,
                cmp;



        contentPanel.removeAll(true);

        var className = Ext.ClassManager.getNameByAlias(alias);

        var ViewClass = Ext.ClassManager.get(className);

        if (!ViewClass) {
            /* classe non chargee (cache navigateur, fichier manquant...) :
             * message clair plutot qu'une erreur JS silencieuse */
            Ext.MessageBox.show({
                title: 'Erreur',
                width: 420,
                msg: "Impossible d'ouvrir ce menu (vue '" + xtype
                        + "' introuvable).<br/>Videz le cache du navigateur (Ctrl+F5) puis réessayez. "
                        + "Si le problème persiste, signalez le nom de ce menu.",
                buttons: Ext.MessageBox.OK,
                icon: Ext.MessageBox.ERROR
            });
            return;
        }

        // alert("139");
        var clsProto = ViewClass.prototype;
        // alert("141");
        if (clsProto.themes) {
            clsProto.themeInfo = clsProto.themes[themeName];
            if (themeName === 'gray' || themeName === 'access') {
                clsProto.themeInfo = Ext.applyIf(clsProto.themeInfo || {}, clsProto.themes.classic);
            }
        }

        cmp = new ViewClass(
                {
                    nameintern: name_ressource,
                    titre: text,
                    odatasource: ODatatasource

                });

        // Ecrans "colles" a la barre de titre du panneau central : la liste est dans
        // resources/js/correctifs-affichage.js. A poser AVANT contentPanel.add(), car
        // l'entete de l'ecran est masquee et cela doit etre decide avant le rendu.
        if (window.PrestigeAffichage) {
            window.PrestigeAffichage.appliquerSiConcerne(cmp);
            // Meme point d'accroche pour le selecteur de periodes d'analyse : la liste des
            // ecrans concernes vit dans resources/js/selecteur-periodes.js.
            if (window.PrestigeAnalyse) {
                window.PrestigeAnalyse.appliquerSiConcerne(cmp);
            }
        }
        contentPanel.add(cmp);
        if (window.PrestigeRum) {
            window.PrestigeRum.finEcranQuandCalme(xtype);
        }
        if (cmp.floating) {
            cmp.show();
        } else {
            this.centerContent();
        }

        contentPanel.setTitle(text);

        // alert("Ok dd");

        document.title = document.title.split(' - ')[0] + ' - ' + text;
        location.hash = xtype;

        this.updateDescription(clsProto);

        if (clsProto.exampleCode) {
            this.updateCodePreview(clsProto.exampleCode);
        } else {
            this.updateCodePreviewAsync(clsProto, xtype);
        }

        //  alert("Fin");

    },
    onLoadNewComponentWith2DataSource: function (ComponentXtype, ComponentLabel, name_ressource, ODatatasource, ODatatasourceparent) {
        ComponentLabel = this.titreEcran([ComponentXtype], ComponentLabel);
        // alert(ComponentXtype);

        var text = ComponentLabel,
                xtype = ComponentXtype,
                alias = 'widget.' + xtype,
                contentPanel = this.getContentPanel(),
                themeName = Ext.themeName,
                cmp;



        contentPanel.removeAll(true);

        var className = Ext.ClassManager.getNameByAlias(alias);

        var ViewClass = Ext.ClassManager.get(className);

        if (!ViewClass) {
            /* classe non chargee (cache navigateur, fichier manquant...) :
             * message clair plutot qu'une erreur JS silencieuse */
            Ext.MessageBox.show({
                title: 'Erreur',
                width: 420,
                msg: "Impossible d'ouvrir ce menu (vue '" + xtype
                        + "' introuvable).<br/>Videz le cache du navigateur (Ctrl+F5) puis réessayez. "
                        + "Si le problème persiste, signalez le nom de ce menu.",
                buttons: Ext.MessageBox.OK,
                icon: Ext.MessageBox.ERROR
            });
            return;
        }

        // alert("139");
        var clsProto = ViewClass.prototype;
        // alert("141");
        if (clsProto.themes) {
            clsProto.themeInfo = clsProto.themes[themeName];
            if (themeName === 'gray' || themeName === 'access') {
                clsProto.themeInfo = Ext.applyIf(clsProto.themeInfo || {}, clsProto.themes.classic);
            }
        }

        cmp = new ViewClass(
                {
                    nameintern: name_ressource,
                    titre: text,
                    odatasource: ODatatasource,
                    odatatasourceparent: ODatatasourceparent

                });
        contentPanel.add(cmp);
        if (cmp.floating) {
            cmp.show();
        } else {
            this.centerContent();
        }

        contentPanel.setTitle(text);

        // alert("Ok dd");

        document.title = document.title.split(' - ')[0] + ' - ' + text;
        location.hash = xtype;

        this.updateDescription(clsProto);

        if (clsProto.exampleCode) {
            this.updateCodePreview(clsProto.exampleCode);
        } else {
            this.updateCodePreviewAsync(clsProto, xtype);
        }

        //  alert("Fin");

    },
    onLoadNewComponentWith4DataSource: function (ComponentXtype, ComponentLabel, name_ressource, ODatatasource, ODatatasourceparent, ODatatasource1, ODatatasource2) {
        ComponentLabel = this.titreEcran([ComponentXtype], ComponentLabel);
        // alert(ComponentXtype);

        var text = ComponentLabel,
                xtype = ComponentXtype,
                alias = 'widget.' + xtype,
                contentPanel = this.getContentPanel(),
                themeName = Ext.themeName,
                cmp;



        contentPanel.removeAll(true);

        var className = Ext.ClassManager.getNameByAlias(alias);

        var ViewClass = Ext.ClassManager.get(className);

        if (!ViewClass) {
            /* classe non chargee (cache navigateur, fichier manquant...) :
             * message clair plutot qu'une erreur JS silencieuse */
            Ext.MessageBox.show({
                title: 'Erreur',
                width: 420,
                msg: "Impossible d'ouvrir ce menu (vue '" + xtype
                        + "' introuvable).<br/>Videz le cache du navigateur (Ctrl+F5) puis réessayez. "
                        + "Si le problème persiste, signalez le nom de ce menu.",
                buttons: Ext.MessageBox.OK,
                icon: Ext.MessageBox.ERROR
            });
            return;
        }

        // alert("139");
        var clsProto = ViewClass.prototype;
        // alert("141");
        if (clsProto.themes) {
            clsProto.themeInfo = clsProto.themes[themeName];
            if (themeName === 'gray' || themeName === 'access') {
                clsProto.themeInfo = Ext.applyIf(clsProto.themeInfo || {}, clsProto.themes.classic);
            }
        }

        cmp = new ViewClass(
                {
                    nameintern: name_ressource,
                    titre: text,
                    odatasource: ODatatasource,
                    odatatasourceparent: ODatatasourceparent,
                    odatasource1: ODatatasource1,
                    odatasource2: ODatatasource2
                });
        contentPanel.add(cmp);
        if (cmp.floating) {
            cmp.show();
        } else {
            this.centerContent();
        }

        contentPanel.setTitle(text);

        // alert("Ok dd");

        document.title = document.title.split(' - ')[0] + ' - ' + text;
        location.hash = xtype;

        this.updateDescription(clsProto);

        if (clsProto.exampleCode) {
            this.updateCodePreview(clsProto.exampleCode);
        } else {
            this.updateCodePreviewAsync(clsProto, xtype);
        }

        //  alert("Fin");

    },
    /*
     * Retours du 25/11 (1.3) : changement d'ecran (menu, en-tete : menu principal, accueil, mon compte, Metro) avec
     * une vente en cours -> fenetre « mettre en attente et quitter / abandonner / rester » (saisie-vente.js). La
     * navigation demandee reprend une fois le choix fait ; « rester » l'annule. true : navigation retenue.
     */
    venteRetient: function (xtype, fn, args, rester) {
        const me = this, a = Ext.Array.slice(args || []);
        if (!window.PrestigeSaisieVente || !window.PrestigeSaisieVente.retenir) {
            return false;
        }
        return window.PrestigeSaisieVente.retenir(xtype, function () {
            fn.apply(me, a);
        }, rester);
    },
    onNavSelectionChange: function (selModel, records) {
        var record = records[0],
                text = record.get('text'),
                xtype = record.get('id'),
                alias = 'widget.' + xtype,
                contentPanel = this.getContentPanel(),
                themeName = Ext.themeName,
                cmp;



        if (xtype) { // only leaf nodes have ids
            /* « rester » : l'entree du menu est deselectionnee, un nouveau clic dessus repose la question */
            if (this.venteRetient(xtype, this.onNavSelectionChange, arguments, function () {
                selModel.deselectAll(true);
            })) {
                return;
            }

            contentPanel.removeAll(true);

            var className = Ext.ClassManager.getNameByAlias(alias);

            var ViewClass = Ext.ClassManager.get(className);

            // alert("139");
            var clsProto = ViewClass.prototype;
            // alert("141");
            if (clsProto.themes) {
                clsProto.themeInfo = clsProto.themes[themeName];
                if (themeName === 'gray' || themeName === 'access') {
                    clsProto.themeInfo = Ext.applyIf(clsProto.themeInfo || {}, clsProto.themes.classic);
                }
            }

            cmp = new ViewClass();
            contentPanel.add(cmp);
            if (cmp.floating) {
                cmp.show();
            } else {
                this.centerContent();
            }

            contentPanel.setTitle(text);

            // alert("Ok dd");

            document.title = document.title.split(' - ')[0] + ' - ' + text;
            location.hash = xtype;

            this.updateDescription(clsProto);

            if (clsProto.exampleCode) {
                this.updateCodePreview(clsProto.exampleCode);
            } else {
                this.updateCodePreviewAsync(clsProto, xtype);
            }
        } else {
            //alert("Pas ");
        }
    },
    onMaximizeClick: function () {
        var preview = this.getCodePreview(),
                code = preview.getEl().down('.prettyprint').dom.innerHTML;

        var w = new Ext.window.Window({
            rtl: false,
            baseCls: 'x-panel',
            maximized: true,
            title: 'Code Preview',
            plain: true,
            cls: 'preview-container',
            autoScroll: true,
            bodyStyle: 'background-color:white',
            html: '<pre class="prettyprint">' + code + '</pre>',
            closable: false,
            tools: [{
                    type: 'close',
                    handler: function () {
                        w.hide(preview, function () {
                            w.destroy();
                        });
                    }
                }]
        });
        w.show(preview);
    },
    processCodePreview: function (clsProto, text) {
        var me = this,
                lines = text.split('\n'),
                removing = false,
                keepLines = [],
                tempLines = [],
                n = lines.length,
                i, line;

        // Remove all "example" blocks as they are fluff.
        //
        for (i = 0; i < n; ++i) {
            line = lines[i];
            if (removing) {
                if (me.exampleRe.test(line)) {
                    removing = false;
                }
            } else if (me.exampleRe.test(line)) {
                removing = true;
            } else {
                tempLines.push(line);
            }
        }

        // Inline any themeInfo values to clarify the code.
        //
        if (clsProto.themeInfo) {
            var path = ['this', 'themeInfo'];

            function process(obj) {
                for (var name in obj) {
                    var value = obj[name];

                    path.push(name);

                    if (Ext.isPrimitive(value)) {
                        if (Ext.isString(value)) {
                            value = "'" + value + "'";
                        }
                        me.replaceValues(tempLines, path.join('.'), value);
                    } else {
                        process(value);
                    }

                    path.pop();
                }
            }

            process(clsProto.themeInfo);
        }

        // Remove any lines with remaining (unused) themeInfo. These properties will
        // be "undefined" for this theme and so are useless to the example.
        //
        for (i = 0, n = tempLines.length; i < n; ++i) {
            line = tempLines[i];
            if (line.indexOf('themeInfo') < 0) {
                keepLines.push(line);
            }
        }

        var code = keepLines.join('\n');
        code = Ext.htmlEncode(code);
        clsProto.exampleCode = code;
    },
    replaceValues: function (lines, text, value) {
        var n = lines.length,
                i, pos, line;

        for (i = 0; i < n; ++i) {
            line = lines[i];
            pos = line.indexOf(text);
            if (pos >= 0) {
                lines[i] = line.split(text).join(String(value));
            }
        }
    },
    updateCodePreview: function (text) {
        this.getCodePreview().update(
                '<pre id="code-preview-container" class="prettyprint">' + text + '</pre>'
                );
        prettyPrint();
    },
    updateCodePreviewAsync: function (clsProto, xtype) {
    // Désactivé en production : évite de recharger inutilement le fichier JS de la vue.
    // Ce chargement bloquait les appels API comme /produit-search/fiche.
    try {
        this.updateCodePreview('');
    } catch (e) {
        // Aucun traitement nécessaire si le panneau codePreview n'existe pas.
    }
},
    updateDescription: function (clsProto) {
        let description = clsProto.exampleDescription,
                descriptionPanel = this.getDescriptionPanel();

        if (Ext.isArray(description)) {
            clsProto.exampleDescription = description = description.join('');
        }
        if (description != null && description != undefined) {
            descriptionPanel.update(description);
        }

    },
    centerContent: function () {
        var contentPanel = this.getContentPanel(),
                body = contentPanel.body,
                item = contentPanel.items.getAt(0),
                align = 'c-c',
                overflowX,
                overflowY,
                offsets;

        // Le metro (mainmenumanager) occupe tout le content panel et gere
        // lui-meme sa taille et sa position : ne pas le recentrer.
        if (item && item.isXType && item.isXType('mainmenumanager')) {
            return;
        }

        // L'ecran de vente (doventemanager) se colle en haut a gauche du
        // corps, sans centrage ni decalage : son bandeau VENTE AU COMPTANT
        // touche directement la barre de titre "Ventes" du panneau central.
        // doventeendepot est la duplication « vente en depot » du meme ecran : meme traitement.
        if (item && item.isXType && (item.isXType('doventemanager') || item.isXType('doventeendepot'))) {
            return;
        }

        // Ecrans colles a l'entete (PrestigeAffichage.collerAuConteneur, cf.
        // resources/js/correctifs-affichage.js). alignTo() positionne l'ecran en ABSOLU et le
        // CENTRE dans le corps du panneau : sur un ecran plein page, la moitie de la place
        // perdue passait au-dessus, d'ou la grande bande de fond entre la barre de titre du
        // panneau central et l'entete de l'ecran. Ces ecrans-la se placent eux-memes en haut
        // a gauche et prennent toute la place : les centrer les decalerait a nouveau.
        if (item && item.collerEnHaut) {
            return;
        }

        if (item) {
            overflowX = (body.getWidth() < (item.getWidth() + 40));
            overflowY = (body.getHeight() < (item.getHeight() + 40));

            if (overflowX && overflowY) {
                align = 'tl-tl';
                offsets = [20, 20];
            } else if (overflowX) {
                align = 'l-l';
                offsets = [20, 0];
            } else if (overflowY) {
                align = 't-t';
                offsets = [0, 20];
            }

            item.alignTo(contentPanel.body, align, offsets);
        }
    },
    onGeneratePdfFile: function (url_generate) {
        window.open(url_generate);
    },
    onLunchPrinter: function (url_printer) {
        this.ShowWaitingProcess();
        Ext.Ajax.request({
            url: url_printer,
            success: function (response)
            {
                var object = Ext.JSON.decode(response.responseText, false);
//                this.StopWaitingProcess();
                boxWaitingProcess.hide();
                if (object.success === "0") {
                    Ext.MessageBox.alert('Error Message', object.errors);
                    return;
                }

            },
            failure: function (response)
            {

                var object = Ext.JSON.decode(response.responseText, false);
                console.log("Bug " + response.responseText);
                Ext.MessageBox.alert('Error Message', response.responseText);

            }
        });

    },
    ShowWaitingProcess: function () {
        boxWaitingProcess = Ext.MessageBox.wait('Veuillez patienter . . .', 'En cours de traitement!');
    },
    StopWaitingProcess: function () {
        boxWaitingProcess.hide();
    },
    GetComponentById: function (Ovalue_component_id) {
        var Ocomponent = Ext.getCmp('' + Ovalue_component_id + '');
        return Ocomponent;
    },
    SearchArticle: function (comp_id, url) {

        var OComponent = Me_Workflow.GetComponentById(comp_id);
        var OComponent_val = Me_Workflow.trim(OComponent.getValue());
        var OFamille_store = OComponent;
        if (OComponent_val !== null && OComponent_val !== "" && OComponent_val !== undefined) {
            var OComponent_length = OComponent_val.length;

            var url_final = url + "?search_value=" + OComponent_val;

            if (OComponent_length >= 3) {
             
                var store = OFamille_store.getStore();
                store.getProxy().url = url_final;
                store.load({
                    callback: function () {
                        if (store.getCount() === 1) {
                            var rec = store.getAt(0);
                            OComponent.setValue(rec.get('str_DESCRIPTION'));
                            Ext.getCmp('lg_FAMILLE_ID_VENTE').setValue(rec.get('lg_FAMILLE_ID'));

                        }
                    }
                });
          
            }
        } else {
          
            OFamille_store.getStore().getProxy().url = url;
            OFamille_store.getStore().reload();

        }
    },
    onLunchPrinterBis: function (linkUrl) {
        window.open(linkUrl);
    },
    findColumnByDataIndex: function (grid, columnIndex) {
        var columnFind = grid.headerCt.getHeaderAtIndex(columnIndex);
        return columnFind;
    },

    getMonthToDisplay: function (indiceTab, indiceCurrentMonth) {
        var indiceMonth = "";
        indiceMonth = indiceCurrentMonth - indiceTab;
        return month[(indiceMonth >= 0 ? indiceMonth : 12 + indiceMonth)];
    },
    /**
     * Ouvre une vue dans une FENETRE posee par-dessus l'ecran courant, au lieu de la remplacer.
     *
     * La vue parente reste visible et chargee : en refermant la fenetre on la retrouve telle
     * qu'on l'a laissee, sans rechargement complet. La fenetre est deplacable et redimensionnable,
     * mais non modale : on peut la deplacer pour consulter ce qui se trouve dessous.
     *
     * @param ComponentXtype xtype de la vue a ouvrir
     * @param data           donnees transmises a la vue, comme pour onRedirectTo
     * @param titre          titre de la fenetre
     * @param onFermeture    appelee a la fermeture, pour rafraichir l'ecran parent
     * @return la fenetre creee, ou null si la vue est introuvable
     */
    onOpenInWindow: function (ComponentXtype, data, titre, onFermeture) {
        // Garde-fou : une seconde instance de la meme vue creerait des composants a identifiant
        // fixe en double, ce qu'ExtJS refuse. La fenetre etant modale ce cas ne devrait plus se
        // produire, mais le controle reste : il protege aussi les appels par programme.
        var dejaOuverte = Ext.ComponentQuery.query(ComponentXtype);
        if (dejaOuverte && dejaOuverte.length) {
            var existante = dejaOuverte[0].up('window');
            if (existante) {
                existante.toFront();
                return existante;
            }
        }
        var alias = 'widget.' + ComponentXtype;
        var className = Ext.ClassManager.getNameByAlias(alias);
        var ViewClass = Ext.ClassManager.get(className);
        if (!ViewClass) {
            Ext.MessageBox.show({
                title: 'Erreur',
                width: 420,
                msg: "Impossible d'ouvrir cette vue ('" + ComponentXtype
                        + "' introuvable).<br/>Videz le cache du navigateur (Ctrl+F5) puis reessayez.",
                buttons: Ext.MessageBox.OK,
                icon: Ext.MessageBox.ERROR
            });
            return null;
        }
        // Les deux vues sont declarees a 97 % de large, ce qui convient quand elles occupent
        // l'ecran entier mais laisse une bande vide a droite dans une fenetre. La largeur est
        // forcee ICI, a la construction : les vues restent inchangees pour leurs autres usages.
        var cmp = new ViewClass({data: data, width: '100%'});
        var win = Ext.create('Ext.window.Window', {
            title: titre || '',
            width: Math.max(900, Math.floor(Ext.getBody().getViewSize().width * 0.9)),
            // Pas de hauteur imposee : la fenetre epouse son contenu. Une hauteur fixe laissait
            // une grande zone vide sous les boutons quand la vue etait courte.
            maxHeight: Math.floor(Ext.getBody().getViewSize().height * 0.92),
            modal: true,
            maximizable: true,
            constrainHeader: true,
            autoScroll: true,
            items: [cmp],
            listeners: {
                close: function () {
                    if (onFermeture) {
                        onFermeture();
                    }
                }
            }
        });
        win.show();
        return win;
    },

    onRedirectTo: function (ComponentXtype, data) {
        if (this.venteRetient(ComponentXtype, this.onRedirectTo, arguments)) {
            return;
        }
        var demande = ComponentXtype;
        ComponentXtype = this.ecranReel(ComponentXtype);
        // Experience utilisateur (RUM) : debut de l'ouverture de l'ecran.
        if (window.PrestigeRum) {
            window.PrestigeRum.debutEcran(ComponentXtype);
        }


        var
                xtype = ComponentXtype,
                alias = 'widget.' + xtype,
                contentPanel = this.getContentPanel(),
                themeName = Ext.themeName,
                cmp;



        contentPanel.removeAll(true);

        var className = Ext.ClassManager.getNameByAlias(alias);

        var ViewClass = Ext.ClassManager.get(className);

        if (!ViewClass) {
            /* classe non chargee (cache navigateur, fichier manquant...) :
             * message clair plutot qu'une erreur JS silencieuse */
            Ext.MessageBox.show({
                title: 'Erreur',
                width: 420,
                msg: "Impossible d'ouvrir ce menu (vue '" + xtype
                        + "' introuvable).<br/>Videz le cache du navigateur (Ctrl+F5) puis réessayez. "
                        + "Si le problème persiste, signalez le nom de ce menu.",
                buttons: Ext.MessageBox.OK,
                icon: Ext.MessageBox.ERROR
            });
            return;
        }

        // alert("139");
        var clsProto = ViewClass.prototype;
        // alert("141");
        if (clsProto.themes) {
            clsProto.themeInfo = clsProto.themes[themeName];
            if (themeName === 'gray' || themeName === 'access') {
                clsProto.themeInfo = Ext.applyIf(clsProto.themeInfo || {}, clsProto.themes.classic);
            }
        }

        cmp = new ViewClass(
                {

                    data: data

                });
        // Ecrans "colles" : meme regle que onLoadNewComponent - ce chemin (menu Metro)
        // ouvrait les ecrans sans leur appliquer la presentation collee.
        if (window.PrestigeAffichage) {
            window.PrestigeAffichage.appliquerSiConcerne(cmp);
            // Meme point d'accroche pour le selecteur de periodes d'analyse : la liste des
            // ecrans concernes vit dans resources/js/selecteur-periodes.js.
            if (window.PrestigeAnalyse) {
                window.PrestigeAnalyse.appliquerSiConcerne(cmp);
            }
        }
        contentPanel.add(cmp);
        if (window.PrestigeRum) {
            window.PrestigeRum.finEcranQuandCalme(xtype);
        }
        if (cmp.floating) {
            cmp.show();
        } else {
            this.centerContent();
        }
        /* defaut du 15/12 : ce chemin (icones de l'en-tete, pastilles, retours de vente) ne posait pas le titre du
           panneau central, qui gardait celui de l'ecran precedent (« Gestion des réserves » a l'ouverture de « Tâches
           en attente »). Titre : libelle du menu, sinon titre de la vue ; sans l'un ni l'autre, rien ne change. */
        var titre = this.titreEcran([demande, xtype], '') || (typeof clsProto.title === 'string' ? clsProto.title : '');
        if (titre && String(titre).replace(/&nbsp;/g, '').trim()) {
            contentPanel.setTitle(titre);
            document.title = document.title.split(' - ')[0] + ' - ' + titre;
        }


        this.updateDescription(clsProto);

        if (clsProto.exampleCode) {
            this.updateCodePreview(clsProto.exampleCode);
        } else {
            this.updateCodePreviewAsync(clsProto, xtype);
        }



    }

});
