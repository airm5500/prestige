/*
 * To change this license header, choose License Headers in Project Properties.
 * To change this template file, choose Tools | Templates
 * and open the template in the editor.
 */


/* global Ext */

Ext.define('testextjs.view.vente.VenteVNO', {
    extend: 'Ext.panel.Panel',
    requires: ['testextjs.view.vente.SuiviConsoFenetre', 'testextjs.view.vente.ClientStandardFenetre',
        'testextjs.view.vente.VentesAttenteFenetre'],
    xtype: 'ventevno',
    statics: {
        /* lignes deja affichees : le triangle ne clignote qu'a l'ajout de la ligne, puis reste fixe */
        trianglesVus: {},
        /**
         * Retour du 05/11 : repere de l'ordonnancier devant le nom du produit, un triangle avec « ! » a l'interieur.
         * Violet : produit sensible ; rouge : soumis a ordonnance avec un code tableau ; les deux si les deux.
         */
        trianglesOrdonnancier: function (r) {
            const vus = testextjs.view.vente.VenteVNO.trianglesVus;
            const cle = r.get('lgPREENREGISTREMENTDETAILID') || r.id;
            /* la grille redessine la ligne juste apres l'ajout (reponse du serveur) : clignotement pendant 4 s depuis le
               premier affichage, fixe ensuite */
            const nouveau = cle && (!vus[cle] || Date.now() - vus[cle] < 4000);
            const tableau = r.get('scheduled') && Ext.String.trim(String(r.get('codeTableau') || '')) !== '';
            const triangle = function (genre, info) {
                return '<span class="vp-triangle vp-triangle-' + genre + (nouveau ? ' vp-triangle-nouveau' : '')
                        + '" data-qtip="' + Ext.String.htmlEncode(info) + '" aria-label="' + Ext.String.htmlEncode(info) + '">'
                        + '<svg viewBox="0 0 16 14" width="16" height="14" aria-hidden="true"><path d="M8 1 15 13H1Z"/>'
                        + '<text x="8" y="12" text-anchor="middle">!</text></svg></span>';
            };
            let t = '';
            if (r.get('sensible')) {
                t += triangle('sensible', 'Produit sensible : inscrit à l\'ordonnancier, médecin demandé à la clôture');
            }
            if (tableau) {
                t += triangle('ordonnancier', 'Produit de l\'ordonnancier (soumis à ordonnance, tableau '
                        + Ext.String.trim(String(r.get('codeTableau'))) + ') : médecin demandé à la clôture');
            }
            if (t && cle && !vus[cle]) {
                vus[cle] = Date.now();
            }
            return t;
        }
    },
//    frame: true,
    border: 0,
    width: '100%',
    height: 'auto',
    minHeight: 570,
    cls: 'custompanel vp-vente vp-focus-zone',
    layout: {
        type: 'vbox',
        align: 'stretch'
    },
    initComponent: function () {
        let store_typereglement = new Ext.data.Store({
            model: 'testextjs.model.caisse.Reglement',
            pageSize: null,
            autoLoad: false,
            /* retour du 25/10 : « Virement » n'est pas propose a la caisse (il reste ailleurs : differes, facturation) */
            filters: [function (r) {
                    return r.get('lgTYPEREGLEMENTID') !== '6';
                }],
            proxy: {
                type: 'ajax',
                url: '../api/v1/common/reglement',
                reader: {
                    type: 'json',
                    root: 'data',
                    totalProperty: 'total'
                }
            }
        });
        let produit = new Ext.data.Store({
            model: 'testextjs.model.caisse.Produit',
            /* plan du 14/11, point 9 : 15 produits par recherche */
            pageSize: 15,
            autoLoad: false,
            proxy: {
                type: 'ajax',
                url: '../api/v1/vente/search',
                /* retour du 06/12/2026 : les kits actifs dont le nom ou le code contient le texte tape sont proposes
                 * en tete de liste (la vente par kit ne passait que par le code complet + Entree) */
                extraParams: {kits: true},
                reader: {
                    type: 'json',
                    root: 'data',
                    totalProperty: 'total'
                }
            },
            // Ajoutez ceci pour filtrer les données au chargement
            listeners: {
                load: function (store, records, successful, operation, eOpts) {
                    if (successful) {
                        // Filtrer les produits dont le nom ne commence pas par "RV "
                        store.filterBy(function (record) {
                            var nom = record.get('strNAME');
                            return !nom || !nom.toUpperCase().startsWith('RV ');
                        });
                    }
                }
            }
        });
        let typeremise = new Ext.data.Store({
            model: 'testextjs.model.caisse.TypeRemise',
            pageSize: null,
            autoLoad: false,
            proxy: {
                type: 'ajax',
                url: '../api/v1/common/typeremises',
                reader: {
                    type: 'json',
                    root: 'data',
                    totalProperty: 'total'
                }
            }
        });
        var remise = new Ext.data.Store({
            model: 'testextjs.model.caisse.Remise',
            pageSize: null,
            autoLoad: true,
            proxy: {
                type: 'ajax',
                url: '../api/v1/common/remises-client',
                reader: {
                    type: 'json',
                    root: 'data',
                    totalProperty: 'total'
                }
            }
        });




        var venteDetails = new Ext.data.Store({
            model: 'testextjs.model.caisse.VenteItem',
            pageSize: 10,
            autoLoad: false,
            proxy: {
                type: 'ajax',
                url: '../api/v1/vente/deatails',
                reader: {
                    type: 'json',
                    root: 'data',
                    totalProperty: 'total'
                }
            }
        });
        const me = this;
        Ext.applyIf(me, {

            items: [
                {
                    xtype: 'container',
                    itemId: 'assureContainer',
                    hidden: true,
                    collapsible: false,
                    bodyStyle: 'background:#F0F8FF !important;',
                    defaultType: 'textfield',
                    layout: {type: 'vbox', align: 'stretch'},

                    items: [
                        {
                            xtype: 'container',
                            bodyStyle: 'background:#F0F8FF !important;',
                            layout: {type: 'hbox', align: 'top'},

                            flex: 1,
                            items: [
                                {
                                    xtype: 'fieldset',
                                    style: 'background-color:#F0F8FF !important;',
                                    itemId: 'clientSearchBox',
                                    cls: 'vp-assur-card',
                                    title: '<span style="color:blue;">RECHERCHER LE CLIENT</span>',
                                    flex: 0.6,
                                    // Meme hauteur que les deux cartes voisines, qui viennent de passer a une ligne.
                                    minHeight: 62,
                                    margin: '0 10 0 0',
                                    layout: {type: 'anchor', align: 'middle'},

                                    items: [
                                        {
                                            xtype: 'textfield',
                                            anchor: '100%',
                                            margin: '5 0 0',
                                            itemId: 'clientSearchTextField',
                                            rechercheSansSigne: true, // plan du 11/12, point 4 : ni espace, ni - * + en tete
                                            emptyText: 'Tapez ici pour rechercher un client',
                                            height: 35,
                                            enableKeyEvents: true
                                        }
                                    ]
                                },

                                {
                                    xtype: 'fieldset',
                                    style: 'background-color:#F0F8FF !important;',
                                    title: '<span style="color:blue;">INFOS ASSURE</span>',
                                    itemId: 'assureCmp',
                                    cls: 'vp-assur-card',
                                    margin: '0 5 0 0',
                                    flex: 1.2,
                                    /* Nom, prenoms et matricule tenaient sur TROIS lignes empilees, chacune avec son
                                     * etiquette : 118 px de haut pour trois valeurs courtes. Ils sont maintenant sur
                                     * une seule ligne, et la carte descend a 62 px - autant de gagne pour la grille
                                     * des produits. Hauteur MINIMALE et non fixe : un nom compose suivi d'un long
                                     * matricule se replie tout seul sur une deuxieme ligne au lieu d'etre rogne. */
                                    minHeight: 62,
                                    layout: {
                                        type: 'hbox', pack: 'start',
                                        align: 'middle'
                                    },
                                    items: [
                                        {
                                            xtype: 'container',
                                            /* Mise en page libre et classe vp-ligne-client : les trois champs
                                             * s'enchainent en ligne et reviennent a la ligne d'eux-memes quand la
                                             * place manque. Ils restent TROIS composants distincts, avec leurs
                                             * itemId : tout le code qui les renseigne fonctionne sans changement.
                                             * Pas de flex : le conteneur epouse son contenu, pour que l'icone de
                                             * modification vienne se coller au nom au lieu de partir a droite. */
                                            layout: 'auto',
                                            cls: 'vp-ligne-client',
                                            items: [

                                                {
                                                    xtype: 'displayfield',
                                                    hideLabel: true,
                                                    itemId: 'nomAssure',
                                                    fieldStyle: "color:#333;font-weight:bold;"
                                                }, {
                                                    xtype: 'displayfield',
                                                    hideLabel: true,
                                                    itemId: 'prenomAssure',
                                                    fieldStyle: "color:#333;font-weight:bold;"
                                                },
                                                {
                                                    xtype: 'displayfield',
                                                    hideLabel: true,
                                                    itemId: 'numAssure',
                                                    fieldStyle: "color:#0B57D0;font-weight:bold;",
                                                    // Le matricule entre parentheses, en bleu : c'est lui que la
                                                    // caissiere verifie face a la carte de l'assure.
                                                    renderer: function (v) {
                                                        return v ? '(' + v + ')' : '';
                                                    }
                                                }

                                            ]

                                        },
                                        {
                                            // Icone seule, juste a cote du nom (elle etait rejetee a
                                            // l'extreme droite de la carte). L'infobulle dit ce que fait
                                            // le bouton, et vp-btn-plat retire le cadre bleu du theme.
                                            itemId: 'btnModifierInfo',
                                            iconCls: 'ic7 ic7-client', /* plan du 21/11, point 7.1 (retour du 22/11 : icones restantes) */
                                            tooltip: 'Cliquez ici pour modifier',
                                            cls: 'vp-btn-plat',
                                            margin: '0 0 0 6',
                                            width: 34, height: 34,
                                            xtype: 'button'
                                        },
                                        {
                                            /* Suivi de consommation de l'assure (retour du 30/09), comme pour le
                                             * client standard : fenetre en lecture seule. */
                                            itemId: 'suiviConsoAssure',
                                            iconCls: 'ic7 ic7-suivi', /* plan du 21/11, point 7.1 (retour du 22/11 : icones restantes) */
                                            tooltip: 'Suivi de consommation de ce client',
                                            cls: 'vp-btn-plat',
                                            margin: '0 0 0 2',
                                            width: 34, height: 34,
                                            xtype: 'button',
                                            handler: function (bouton) {
                                                testextjs.view.vente.SuiviConsoFenetre.ouvrirDepuis(bouton);
                                            }
                                        },
                                        {
                                            /* retour du 25/11, point 3 : en assurance et carnet, la fiche client est
                                             * au niveau du client, a cote du suivi de consommation (et non plus dans
                                             * la barre du reglement) */
                                            itemId: 'ficheClientAssure',
                                            iconCls: 'ic7 ic7-fiche',
                                            tooltip: 'Fiche du client : allergies, terrains, mesures, consommation',
                                            cls: 'vp-btn-plat',
                                            margin: '0 0 0 2',
                                            width: 34, height: 34,
                                            hidden: true,
                                            xtype: 'button'
                                        },
                                        {
                                            // Ressort : occupe le reste de la carte.
                                            xtype: 'component',
                                            flex: 1
                                        }
                                    ]

                                },
                                {
                                    xtype: 'fieldset',
                                    style: 'background-color:#F0F8FF !important;',
                                    title: '<span style="color:blue;">INFOS AYANT DROIT</span>',
                                    itemId: 'ayantDroyCmp',
                                    cls: 'vp-assur-card',
                                    flex: 1.2,
                                    // Meme mise en page que la carte de l'assure ci-dessus.
                                    minHeight: 62,
//                                    hidden: true,
                                    layout: {
                                        type: 'hbox', pack: 'start',
                                        align: 'middle'
                                    },
                                    items: [
                                        {
                                            xtype: 'container',
                                            flex: 1,
                                            layout: 'auto',
                                            cls: 'vp-ligne-client',
                                            items: [

                                                {
                                                    xtype: 'displayfield',
                                                    hideLabel: true,
                                                    itemId: 'nomAyantDroit',
                                                    fieldStyle: "color:#333;font-weight:bold;"
                                                }, {
                                                    xtype: 'displayfield',
                                                    hideLabel: true,
                                                    itemId: 'prenomAyantDroit',
                                                    fieldStyle: "color:#333;font-weight:bold;"
                                                },
                                                {
                                                    xtype: 'displayfield',
                                                    hideLabel: true,
                                                    itemId: 'numAyantDroit',
                                                    fieldStyle: "color:#0B57D0;font-weight:bold;",
                                                    renderer: function (v) {
                                                        return v ? '(' + v + ')' : '';
                                                    }
                                                }

                                            ]

                                        },
                                        {
                                            xtype: 'container',
                                            width: 44,
                                            layout: {type: 'vbox', align: 'middle'},
                                            items: [

                                                {
                                                    itemId: 'btnModifierAyant',
                                                    iconCls: 'ic7 ic7-ayant', /* plan du 21/11, point 7.1 (retour du 22/11 : icones restantes) */
                                                    tooltip: 'Cliquez ici pour choisir un autre ayant droit',
                                                    // Meme presentation que le bouton de la carte client : icone sans cadre.
                                                    cls: 'vp-btn-plat',
                                                    width: 34, height: 34,
                                                    xtype: 'button'

                                                }

                                            ]
                                        }
                                    ]

                                }
                            ]
                        },
                        {

                            xtype: 'fieldset',
                            title: '<span style="color:blue;">INFOS TIERS PAYANTS</span>',
                            itemId: 'tpContainer',
                            cls: 'vp-tp-card',
                            layout: {type: 'fit'},
                            bodyStyle: 'background:#F0F8FF !important;',
                            flex: 1,
                            items: [
                                {
                                    layout: {type: 'hbox', align: 'stretch'},
                                    cls: 'background_gray',
                                    bodyStyle: 'background:#F0F8FF !important;',
                                    xtype: 'form',
                                    border: 0,
                                    items: []
                                }
                            ]

                        }
                    ]
                },

                /*
                 * Refonte "Direction A" : poste d'encaissement en deux colonnes.
                 * Colonne gauche = zone de travail (produit + panier),
                 * colonne droite = rail de paiement (totaux + règlement + actions).
                 * Contrat contrôleur inchangé : mêmes itemId, mêmes xtypes parents
                 * (fieldset/container/fieldcontainer/toolbar), mêmes états initiaux.
                 */
                {
                    xtype: 'container',
                    itemId: 'venteColumns',
                    cls: 'vp-columns',
                    layout: {type: 'hbox', align: 'stretchmax'},
                    items: [
                        {
                            xtype: 'container',
                            itemId: 'venteColLeft',
                            cls: 'vp-col-left',
                            flex: 1,
                            padding: '0 2 0 2',
                            layout: {type: 'vbox', align: 'stretch'},
                            items: [
                                {
                                    xtype: 'fieldset',
                                    itemId: 'produitContainer',
                                    title: '<span style="color:blue;">RECHERCHER UN PRODUIT</span>',
                                    collapsible: false,
                                    defaultType: 'textfield',
                                    layout: 'anchor',
                                    /* section fusionnée (produit + infos) : fond légèrement teinté */
                                    cls: 'background_gray vp-produit-card',
                                    defaults: {
                                        anchor: '100%'
                                    },
                                    items: [
                                        {
                                            xtype: 'fieldcontainer',
                                            layout: 'hbox',
                                            height: 38,
                                            defaultType: 'textfield',
                                            /* icone gelule a la place du libelle PRODUIT (gain de place) :
                                             * grande taille pour occuper la zone du libelle, sans separateur ':' */
                                            fieldLabel: '<span style="font-size:30px;line-height:34px;" title="Produit">&#128138;</span>',
                                            labelSeparator: '',
                                            items: [
                                                {
                                                    xtype: 'combobox',
                                                    height: 30,
                                                    margin: '3 10 3 0',
                                                    itemId: 'produit',
                                                    /* plan du 11/12, point 4 : ni espace, ni « - », « * » ou « + » en tete */
                                                    rechercheSansSigne: true,
                                                    store: produit,
                                                    pageSize: 15,
                                                    valueField: 'lgFAMILLEID',
                                                    displayField: 'strNAME',
                                                    flex: 2,
                                                    queryMode: 'remote',
                                                    autoSelect: true,
                                                    typeAhead: false,
                                                    typeAheadDelay: 0,
                                                    forceSelection: true,
                                                    minChars: 3,
                                                    queryCaching: false,
                                                    emptyText: 'Choisir un article par Nom ou Cip...',
                                                    /* plan du 14/11, point 9 : liste plus large que la saisie si les noms le demandent
                                                     * (nom entier, sur une ligne), 15 produits sans barre de defilement */
                                                    matchFieldWidth: false,
                                                    listConfig: {
                                                        loadingText: 'Recherche...',
                                                        emptyText: 'Pas de données trouvées.',
                                                        cls: 'vente-recherche-produit',
                                                        minWidth: 560,
                                                        maxWidth: 1100,
                                                        maxHeight: 560,
                                                        getInnerTpl: function () {
                                                            /* couleur du texte selon le stock : <0 rouge, =0 violet, >0 vert ;
                                                             * plan du 14/11, point 9 : colonne CIP d'au moins 110 px, sans retour a la ligne,
                                                             * suivie d'un ecart : un CIP de 13 chiffres ne chevauche plus le nom
                                                             * contre-verification de Codex (06/12) : nom et code du kit encodes (un libelle a chevrons
                                                             * etait lu comme une balise) */
                                                            return '<tpl for="."><tpl if="kitCode"><span class="vrp-ligne vrp-kit" style="color:#1565C0;font-weight:bold;"><span class="vrp-cip">{kitCode:htmlEncode}</span><span class="vrp-badge-kit" style="background:#1565C0;color:#fff;border-radius:3px;padding:0 4px;margin-right:6px;font-size:11px;">KIT</span>{strNAME:htmlEncode} <span class="vrp-prix"> ( {intPRICE} )</span> <span class="vrp-dispo" style="font-weight:normal;"> dispo {intNUMBERAVAILABLE}</span></span><tpl elseif="intNUMBERAVAILABLE < 0"><span class="vrp-ligne" style="color:#D32F2F;font-weight:bold;"><span class="vrp-cip">{intCIP}</span>{strNAME} <span class="vrp-prix"> ( {intPRICE} )</span></span><tpl elseif="intNUMBERAVAILABLE == 0"><span class="vrp-ligne" style="color:#8E24AA;font-weight:bold;"><span class="vrp-cip">{intCIP}</span>{strNAME} <span class="vrp-prix"> ( {intPRICE} )</span></span><tpl else><span class="vrp-ligne" style="color:#2E7D32;font-weight:bold;"><span class="vrp-cip">{intCIP}</span>{strNAME} <span class="vrp-prix"> ( {intPRICE} )</span></span></tpl></tpl>';

                                                        }
                                                    }

                                                },
                                                {
                                                    xtype: 'textfield',
                                                    value: 1,
                                                    itemId: 'qtyField',
                                                    fieldLabel: 'QD:',
                                                    /* plan du 14/11, point 9 : largeur fixe (elle prenait un tiers de la ligne) */
                                                    width: 110,
                                                    height: 30,
                                                    margin: '3 0 3 0',
                                                    labelWidth: 30,
                                                    emptyText: 'Quantité',
                                                    selectOnFocus: true,
                                                    enableKeyEvents: true

                                                }

                                            ]
                                        },
                                        {
                                            /* infos produit sous la zone de choix : Stock + Rayon en gras,
                                             * rapprochés (largeurs fixes) pour garder la section basse
                                             * (ex-section INFOS PRODUITS fusionnée ici, remise déplacée
                                             * dans la barre de la grille) */
                                            xtype: 'container',
                                            layout: 'hbox',
                                            height: 22,
                                            margin: '0 0 0 105',
                                            items: [
                                                {
                                                    xtype: 'displayfield',
                                                    fieldLabel: 'Stock',
                                                    labelWidth: 45,
                                                    labelStyle: 'font-weight:bold;',
                                                    itemId: 'stockField',
                                                    fieldStyle: "color:#0D47A1;font-weight:bold;",
                                                    width: 130

                                                },
                                                {
                                                    xtype: 'displayfield',
                                                    fieldLabel: 'Rayon',
                                                    labelWidth: 50,
                                                    labelStyle: 'font-weight:bold;',
                                                    itemId: 'emplacementId',
                                                    fieldStyle: "color:#0D47A1;font-weight:bold;",
                                                    margin: '0 0 0 20',
                                                    flex: 1
                                                },
                                                {
                                                    /* Retours du 12/09 (point 12) : peremption la plus proche du
                                                       produit choisi, lot et quantite restante ; vide sans lot.
                                                       Clignote a moins de six mois, sinon bleu gras. */
                                                    xtype: 'displayfield',
                                                    fieldLabel: 'Péremption',
                                                    labelWidth: 75,
                                                    labelStyle: 'font-weight:bold;',
                                                    itemId: 'peremptionProcheId',
                                                    /* retours du 14/10 : une seule ligne, detail en infobulle */
                                                    cls: 'peremption-champ',
                                                    margin: '0 0 0 20',
                                                    flex: 1.6,
                                                    listeners: {
                                                        change: function (champ, valeur) {
                                                            if (champ.inputEl) {
                                                                champ.inputEl.dom.setAttribute('title', String(valeur || '').replace(/<[^>]+>/g, ''));
                                                            }
                                                        }
                                                    }
                                                }
                                            ]
                                        }
                                    ]
                                },
                                {
                                    xtype: 'fieldset',
                                    title: '<span style="color:blue;">LISTE DES ARTICLES CHOISIS</span>',
                                    collapsible: false,
                                    itemId: 'gridContainer',
                                    defaultType: 'textfield',
                                    layout: 'anchor',
                                    defaults: {
                                        anchor: '100%'
                                    },
                                    items: [
                                        {
                                            /* Retours du 07/10 : interactions entre les lignes (DS Pharmagora), si
                                             * KEY_INTERACTIONS_VENTE = 1. Bandeau non bloquant, jamais de fenetre. */
                                            xtype: 'component', itemId: 'bandeauInteractions', hidden: true,
                                            cls: 'inter-bandeau', margin: '0 0 6 0'
                                        },
                                        {
                                            /* Demande du 05/12 : contre-indications du dossier du client (terrains,
                                             * allergies) x produits de la vente. Mode A : avertissement ; mode B :
                                             * levee dans le bouton, jamais de fenetre. */
                                            xtype: 'component', itemId: 'bandeauContreIndications', hidden: true,
                                            cls: 'ci-bandeau', margin: '0 0 6 0'
                                        },
                                        {

                                            xtype: 'gridpanel',
                                            itemId: 'venteGrid',
                                            selModel: {
                                                selType: 'cellmodel',
                                                mode: 'SINGLE'
                                            },
                                            plugins: [
                                                Ext.create('Ext.grid.plugin.CellEditing',
                                                        {
                                                            clicksToEdit: 1,
                                                            pluginId: 'cellplugin'
                                                        })
                                            ],
                                            margin: '0 0 5 0',
                                            store: venteDetails,
                                            height: 'auto',
                                            /* comptant : la grille s'étire pour que l'écran ait la même
                                             * hauteur qu'en assurance (le contrôleur passe à 250 quand le
                                             * bandeau assurance est affiché) */
                                            minHeight: 440,
                                            viewConfig: {
                                                /* cas 1 du 03/11 : ligne cochée « C » sur fond jaune pâle ;
                                                 * aucune classe tant qu'aucune ligne n'est cochée */
                                                getRowClass: function (record) {
                                                    return record.get('comptant') ? 'vp-ligne-comptant' : '';
                                                }
                                            },
                                            columns: [
                                                {
                                                    text: '#',
                                                    width: 45,
                                                    dataIndex: 'lgPREENREGISTREMENTDETAILID',
                                                    hidden: true

                                                },
                                                {
                                                    xtype: 'rownumberer',
                                                    // retour du 05/11 : numeros de ligne gardes, sans titre
                                                    text: '',
                                                    itemId: 'colNumeroLigne',
                                                    width: 34,
                                                    sortable: true
                                                }, {
                                                    text: 'C.CIP',
                                                    // plan du 06/11, point 4 : affichage reduit a 13 caracteres (140 px : 13 chiffres en gras 14 px, plus le
                                                    // retrait de 8 px de chaque cote de la cellule), la place va a DESIGNATION
                                                    width: 140,
                                                    sortable: true,
                                                    dataIndex: 'intCIP'
                                                }, {
                                                    text: 'DESIGNATION',
                                                    flex: 2.5,
                                                    sortable: true,
                                                    dataIndex: 'strNAME',
                                                    // audit 05 PR-01 : prix fixe par une promotion (comptant)
                                                    renderer: function (v, m, r) {
                                                        // retour du 05/11 (remplace les pastilles SENSIBLE / ORDONNANCIER du cas 3) :
                                                        // triangle « ! » AVANT le nom, visible meme si le nom est long ; violet = sensible,
                                                        // rouge = soumis a ordonnance avec code tableau, les deux si les deux
                                                        var t = testextjs.view.vente.VenteVNO.trianglesOrdonnancier(r) + Ext.String.htmlEncode(v);
                                                        if (r.get('promotion')) {
                                                            // plan du 06/11, point 3.1 : en vert, comme le « Oui » de la liste des promotions (vente-theme.css)
                                                            // point 3.2 : meme texte que le ticket (« PROMOTION 5+1 OFFERT(S) »)
                                                            t += ' <span class="vp-promo-texte">'
                                                                    + Ext.String.htmlEncode(r.get('mentionPromotion') || 'PROMOTION')
                                                                    + '</span>';
                                                        }
                                                        // cas 1 du 03/11 : pastille de la ligne cochée « C »
                                                        if (r.get('comptant')) {
                                                            t += ' <span class="vp-cpt-pastille">COMPTANT</span>';
                                                        }
                                                        // vente par kit (05/12) : une pastille par kit porte par la ligne : nom, - nombre +, et x pour
                                                        // retirer le kit entier (1er clic : « Retirer le kit ? » dans la pastille, 2e clic : retrait)
                                                        var ctr = testextjs.app ? testextjs.app.getController('VenteCtr') : null;
                                                        Ext.each(r.get('kits') || [], function (k) {
                                                            var arme = ctr && ctr.kitARetirer && ctr.kitARetirer.id === k.kitVenteId;
                                                            var id = Ext.String.htmlEncode(k.kitVenteId);
                                                            t += ' <span class="vp-kit-pastille" data-kit="' + id + '" data-nombre="' + (k.nombre || 1) + '">KIT '
                                                                    + Ext.String.htmlEncode(k.libelle || k.code || '')
                                                                    + ' <a class="vp-kit-action vp-kit-moins" data-action="moins" title="Un kit de moins">−</a>'
                                                                    + ' ×' + (k.nombre || 1)
                                                                    + ' <a class="vp-kit-action vp-kit-plus" data-action="plus" title="Un kit de plus">+</a>'
                                                                    + (arme ? ' <a class="vp-kit-action vp-kit-retirer" data-action="retirer">Retirer le kit ?</a>'
                                                                            : ' <a class="vp-kit-action vp-kit-croix" data-action="retirer" title="Retirer le kit entier">✕</a>')
                                                                    + '</span>';
                                                        });
                                                        return t;
                                                    }
                                                }, {
                                                    xtype: 'numbercolumn',
                                                    header: 'QD',
                                                    dataIndex: 'intQUANTITY',
                                                    format: '0,000.',
                                                    align: 'right',
                                                    tdCls: 'vp-col-qd',
                                                    // retour du 05/11 : largeur d'une quantite de 3 chiffres
                                                    width: 48,
                                                    editor: {
                                                        xtype: 'numberfield',
                                                        allowBlank: true,
                                                        minValue: 1,
                                                        /* virgule et point admis a la frappe : une decimale est refusee avec un message (retour du 25/10) */
                                                        maskRe: /[0-9.,]/,
                                                        /* sinon le champ refait son propre filtre (chiffres et virgule) : le point du pave numerique
                                                           etait ignore et « 1.5 » devenait 15 */
                                                        disableKeyFilter: true,
                                                        selectOnFocus: true,
                                                        hideTrigger: true
                                                    }
                                                }, {
                                                    text: 'QS',
                                                    xtype: 'numbercolumn',
                                                    width: 48,
                                                    sortable: true,
                                                    dataIndex: 'intQUANTITYSERVED',
                                                    MaskRe: /[0-9.]/,
                                                    minValue: 0,
                                                    format: '0,000.',
                                                    align: 'right',
                                                    editor: {
                                                        xtype: 'numberfield',
                                                        allowBlank: true,
                                                        /* virgule et point admis a la frappe : une decimale est refusee avec un message (retour du 25/10) */
                                                        maskRe: /[0-9.,]/,
                                                        /* sinon le champ refait son propre filtre (chiffres et virgule) : le point du pave numerique
                                                           etait ignore et « 1.5 » devenait 15 */
                                                        disableKeyFilter: true,
                                                        selectOnFocus: true,
                                                        hideTrigger: true
                                                    },
                                                    renderer: function (value, metadata, record) {

                                                        if (record.get('BISAVOIR') === true) {
                                                            metadata.style = "color: red;font-weight: bold;";
//
                                                        }
                                                        return value;
                                                    }
                                                },
                                                {
                                                    text: 'P.U',
                                                    xtype: 'numbercolumn',
                                                    // retour du 05/11 : a la largeur d'un prix (« 100.000 »), plus etiree
                                                    width: 80,
                                                    sortable: true,
                                                    dataIndex: 'intPRICEUNITAIR',
                                                    format: '0,000.',
                                                    align: 'right',
                                                    editor: {
                                                        xtype: 'numberfield',
                                                        MaskRe: /[0-9.]/,
                                                        minValue: 1,
                                                        allowBlank: true,
                                                        selectOnFocus: true,
                                                        hideTrigger: true
                                                    }

                                                },
                                                {
                                                    text: 'P.REF',
                                                    xtype: 'numbercolumn',
                                                    flex: 1,
                                                    hidden: true,
                                                    sortable: true,
                                                    dataIndex: 'calculationBasePrice',
                                                    format: '0,000.',
                                                    align: 'right'

                                                },

                                                {
                                                    text: 'MONTANT',
                                                    // retour du 05/11 : plus etroit (un montant de 7 chiffres tient)
                                                    width: 90,
                                                    xtype: 'numbercolumn',
                                                    sortable: true,
                                                    dataIndex: 'intPRICE',
                                                    format: '0,000.',
                                                    align: 'right'
                                                },
                                                {
                                                    xtype: 'actioncolumn',
                                                    width: 42,
                                                    sortable: false,
                                                    menuDisabled: true,
                                                    items: [{
                                                            icon: 'resources/images/icons/fam/delete.png',
                                                            tooltip: 'Supprimer le produit',
                                                            scope: this
                                                            , getClass: function (value, metadata, record) {
                                                                if (record.get('bISAVOIR') === true) {
                                                                    return 'x-hide-display';
                                                                }
                                                            }
                                                        }]
                                                }],
                                            dockedItems: [

                                                {
                                                    xtype: 'toolbar',
                                                    dock: 'top',
                                                    ui: 'footer',
                                                    itemId: 'querytoolbar',
                                                    items: [
                                                        {
                                                            xtype: 'textfield',
                                                            itemId: 'query',
                                                            rechercheSansSigne: true,
                                                            emptyText: 'Recherche d\'un produit',
                                                            width: '24%',
                                                            height: 35,
                                                            enableKeyEvents: true
                                                        }, '-', {
                                                            text: 'rechercher',
                                                            tooltip: 'rechercher',
                                                            scope: this,
                                                            itemId: 'btnRecherche',
                                                            cls: 'btn-primarya',
                                                            iconCls: 'searchicon'

                                                        }, '-',
                                                        {
                                                            xtype: 'combobox',
                                                            height: 30,
                                                            fieldLabel: 'TYPE REMISE ',
                                                            itemId: 'typeRemise',
                                                            store: typeremise,
                                                            editable: false,
                                                            hidden: true,
                                                            pageSize: null,
                                                            valueField: 'lgTYPEREMISEID',
                                                            displayField: 'strDESCRIPTION',
                                                            typeAhead: false,
                                                            width: 200,
                                                            queryMode: 'remote',
                                                            enableKeyEvents: true,
                                                            minChars: 3,
                                                            emptyText: 'Choisir un type remise...',
                                                            triggerAction: 'all'

                                                        },
                                                        {
                                                            xtype: 'combobox',
                                                            height: 30,
                                                            fieldLabel: 'REMISE',
                                                            itemId: 'remise',
                                                            store: remise,
                                                            editable: false,
                                                            pageSize: null,
                                                            valueField: 'lgREMISEID',
                                                            displayField: 'strNAME',
                                                            typeAhead: false,
                                                            width: 250,
                                                            queryMode: 'remote',
                                                            labelWidth: 55,
                                                            enableKeyEvents: true,
                                                            emptyText: 'Choisir une remise...'

                                                        }, '-',
                                                        {
                                                            xtype: 'displayfield',
                                                            fieldLabel: 'TOTAL',
                                                            itemId: 'totalField',
                                                            flex: 1,
                                                            labelWidth: 52,
                                                            labelStyle: 'font-weight:bold;',
                                                            cls: 'vp-total-badge',
                                                            renderer: function (v) {
                                                                return Ext.util.Format.number(v, '0,000.') + ' CFA';
                                                            },
                                                            value: 0
                                                        }
                                                    ]
                                                },
                                                {
                                                    xtype: 'toolbar',
                                                    dock: 'bottom',
                                                    itemId: 'pagingtoolbar',
                                                    items: [
                                                        {
                                                            xtype: 'pagingtoolbar',
                                                            displayInfo: true,
                                                            flex: 2,
                                                            /* demande du 29/10 (point 3) : nombre de lignes en gras */
                                                            displayMsg: '<b class="vp-nombre-lignes">nombre(s) de ligne(s) : {2}</b>',
                                                            pageSize: 10,
                                                            store: venteDetails,
                                                            /* Date et heure de creation de la vente en cours, juste
                                                             * apres le bouton d'actualisation. Vide tant qu'aucune
                                                             * vente n'est ouverte ; remise a jour a chaque
                                                             * rechargement de la liste des articles - c'est le
                                                             * moment ou la vente courante vient de changer (premier
                                                             * article, rappel d'une vente, remise a zero). */
                                                            listeners: {
                                                                afterrender: function (barre) {
                                                                    var rafraichir = barre.down('#refresh');
                                                                    var position = rafraichir ? barre.items.indexOf(rafraichir) + 1 : barre.items.getCount();
                                                                    var texte = barre.insert(position, {
                                                                        xtype: 'tbtext', itemId: 'dateCreationVente', text: '',
                                                                        style: 'color:#1f4e79;font-weight:600;margin-left:6px;'
                                                                    });
                                                                    var majDate = function () {
                                                                        var ctrl = testextjs.app.getController('VenteCtr');
                                                                        // « current » est la propriete que le controleur affecte directement a chaque changement de vente.
                                                                        var vente = ctrl ? (ctrl.current || (ctrl.getCurrent ? ctrl.getCurrent() : null)) : null;
                                                                        var quand = vente && vente.dateHeureCreation;
                                                                        texte.setText(quand ? 'Créée le ' + quand.replace(' ', ' à ') : '');
                                                                    };
                                                                    barre.mon(barre.getStore(), 'load', majDate);
                                                                    majDate();
                                                                    /* Retours du 12/09 : le nombre de produits (somme des
                                                                       quantites, toutes pages) a cote du nombre de lignes
                                                                       que la pagination affiche deja. */
                                                                    var lignes = barre.insert(position + 1, {
                                                                        xtype: 'tbtext', itemId: 'nombreLignesVente', text: '',
                                                                        style: 'color:#1f4e79;font-weight:600;margin-left:10px;'
                                                                    });
                                                                    var majLignes = function () {
                                                                        var total = barre.getStore().getTotalCount();
                                                                        var ctrl = testextjs.app.getController('VenteCtr');
                                                                        var vente = ctrl ? (ctrl.current || (ctrl.getCurrent ? ctrl.getCurrent() : null)) : null;
                                                                        if (!total || !vente || !vente.lgPREENREGISTREMENTID) {
                                                                            lignes.setText('');
                                                                            return;
                                                                        }
                                                                        Ext.Ajax.request({
                                                                            url: '../api/v1/vente/quantites-vente/' + vente.lgPREENREGISTREMENTID,
                                                                            method: 'GET',
                                                                            success: function (rep) {
                                                                                var o = Ext.JSON.decode(rep.responseText, true) || {};
                                                                                if (!lignes.isDestroyed) {
                                                                                    lignes.setText(o.success ? 'nombre(s) de produit(s) : ' + (o.produits || 0) : '');
                                                                                }
                                                                            }
                                                                        });
                                                                    };
                                                                    barre.mon(barre.getStore(), 'load', majLignes);
                                                                    majLignes();
                                                                }
                                                            }

                                                        }]
                                                }
                                            ]



                                        }
                                    ]
                                },
                                {
                                    xtype: 'fieldset',
                                    title: '<span style="color:blue;">INFORMATIONS AVOIR</span>',
                                    collapsible: true,
                                    cls: 'background_gray',
                                    defaultType: 'textfield',
                                    itemId: 'infosClientStandard',
                                    hidden: true,
                                    layout: 'anchor',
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
                                                    fieldLabel: 'NOM',
                                                    emptyText: 'Nom ',
                                                    itemId: 'nomClient',
                                                    labelWidth: 40,
                                                    height: 30,
                                                    flex: 0.8,
                                                    margin: '0 15 0 0',
                                                    enableKeyEvents: true


                                                },
                                                {
                                                    fieldLabel: 'PRENOM(s)',
                                                    emptyText: 'Prenom du porteur',
                                                    itemId: 'prenomClient',
                                                    labelWidth: 70,
                                                    height: 30,
                                                    flex: 1,
                                                    margin: '0 15 0 0',
                                                    enableKeyEvents: true

                                                },
                                                {
                                                    fieldLabel: 'T&Eacute;L&Eacute;PHONE',
                                                    emptyText: 'Telephone du client',
                                                    itemId: 'telephoneClient',
                                                    labelWidth: 90,
                                                    height: 30,
                                                    flex: 0.8,
                                                    margin: '0 15 0 0',
                                                    enableKeyEvents: true

                                                },
                                                {
                                                    fieldLabel: 'Commentaire',
                                                    emptyText: 'Commentaire',
                                                    labelWidth: 80,
                                                    height: 30,
                                                    itemId: 'commentaire',
                                                    flex: 1.2,
                                                    margin: '0 15 0 0',
                                                    enableKeyEvents: true

                                                },
                                                {
                                                    /*
                                                     * Suivi de consommation du client (retour du 30/09), seul ajout a
                                                     * l'ecran de vente : une fenetre autonome, lecture seule. Le
                                                     * controleur de la caisse n'est pas modifie : on lui lit seulement
                                                     * le client choisi.
                                                     */
                                                    xtype: 'button',
                                                    itemId: 'suiviConsoClient',
                                                    text: 'Suivi conso',
                                                    iconCls: 'ic7 ic7-suivi', /* plan du 21/11, point 7.1 */
                                                    cls: 'vc-ouvrir',
                                                    height: 30,
                                                    tooltip: 'Suivi de consommation de ce client',
                                                    handler: function (bouton) {
                                                        testextjs.view.vente.SuiviConsoFenetre.ouvrirDepuis(bouton);
                                                    }
                                                },
                                                {
                                                    /*
                                                     * Modifier la fiche du client standard (retour du 30/09) : montre
                                                     * seulement a qui a le droit P_CLIENT_STANDARD_MAJ.
                                                     */
                                                    xtype: 'button',
                                                    itemId: 'modifierClientStandard',
                                                    text: 'Modifier',
                                                    iconCls: 'ic7 ic7-client', /* plan du 21/11, point 7.1 */
                                                    cls: 'vc-ouvrir',
                                                    margin: '0 0 0 6',
                                                    height: 30,
                                                    hidden: true,
                                                    tooltip: 'Modifier la fiche de ce client standard',
                                                    listeners: {
                                                        afterrender: function (bouton) {
                                                            testextjs.view.vente.ClientStandardFenetre.peutModifier(function (ok) {
                                                                if (!bouton.isDestroyed) {
                                                                    bouton.setVisible(ok);
                                                                }
                                                            });
                                                        }
                                                    },
                                                    handler: function (bouton) {
                                                        var nomCtr = bouton.up('doventeendepot') ? 'VenteEnDepotCtr'
                                                                : 'VenteCtr';
                                                        var ctr = testextjs.app.getController(nomCtr);
                                                        var client = ctr && ctr.getClient ? ctr.getClient() : null;
                                                        var vente = ctr && ctr.getCurrent ? ctr.getCurrent() : null;
                                                        var zone = bouton.up('#infosClientStandard');
                                                        Ext.create('testextjs.view.vente.ClientStandardFenetre', {
                                                            clientId: client && client.get ? client.get('lgCLIENTID') : null,
                                                            venteId: vente ? vente.lgPREENREGISTREMENTID : null,
                                                            /* La caisse affiche aussitot la fiche corrigee. */
                                                            surEnregistre: function (c) {
                                                                if (client && client.set) {
                                                                    client.set('strFIRSTNAME', c.nom);
                                                                    client.set('strLASTNAME', c.prenoms);
                                                                    client.set('strADRESSE', c.telephone);
                                                                }
                                                                zone.down('#nomClient').setValue(c.nom);
                                                                zone.down('#prenomClient').setValue(c.prenoms);
                                                                zone.down('#telephoneClient').setValue(c.telephone);
                                                            }
                                                        }).show();
                                                    }
                                                }
                                            ]
                                        }
                                    ]
                                }
                            ]
                        },

                        /* ------- Colonne droite : rail de paiement ------- */
                        {
                            xtype: 'container',
                            itemId: 'venteColRight',
                            cls: 'vp-col-right',
                            width: 400,
                            margin: '0 0 0 12',
                            layout: {type: 'vbox', align: 'stretch'},
                            items: [
                                {
                                    xtype: 'fieldset',
                                    labelAlign: 'center',
                                    title: '<span style="color:blue;">REGLEMENT</span>',
                                    itemId: 'reglementContainer',
                                    layout: 'anchor',
                                    minHeight: 70,

                                    //cls: 'pc-reglement',
                                    cls: 'background_green vp-paycard',
                                    defaults: {
                                        anchor: '100%'
                                    },
                                    collapsible: false,
                                    defaultType: 'textfield',
                                    items: [
                                        {
                                            xtype: 'container',
                                            layout: {type: 'vbox', align: 'stretch'},
                                            itemId: 'reglement',
                                            defaultType: 'textfield',
                                            border: true,
                                            style: 'border-bottom:1px #9999ff solid;padding-bottom:3px;',

                                            margin: '0 0 5 0',
                                            items: [
                                                {
                                                    xtype: 'displayfield',
                                                    fieldLabel: 'NET A PAYER :',
                                                    labelWidth: 165,
                                                    value: 0,
                                                    renderer: function (v) {
                                                        return Ext.util.Format.number(v, '0,000.') + ' CFA';
                                                    },
                                                    itemId: 'montantNet',
                                                    fieldStyle: "color:red;font-size:1.5em;font-weight: bold;",
                                                    margin: '0 0 2 0'

                                                },

                                                {
                                                    xtype: 'displayfield',
                                                    fieldLabel: 'MONTANT REMISE :',
                                                    labelWidth: 165,
                                                    itemId: 'montantRemise',
                                                    value: 0,
                                                    fieldStyle: "color:green;font-size:1.5em;font-weight: bold;",
                                                    margin: '0 0 2 0',
                                                    renderer: function (v) {
                                                        return Ext.util.Format.number(v, '0,000.') + ' CFA';
                                                    }
                                                },
                                                {
                                                    xtype: 'displayfield',
                                                    fieldLabel: 'PART TIERS-PAYANT:',
                                                    labelWidth: 165,
                                                    itemId: 'montantTp',
                                                    hidden: true,
                                                    value: 0,
                                                    fieldStyle: "color:blue;font-size:1.5em;font-weight: bold;",
                                                    margin: '0 0 2 0',
                                                    renderer: function (v) {
                                                        return Ext.util.Format.number(v, '0,000.') + ' CFA';
                                                    }
                                                },
                                                {
                                                    /* demande du 10/12 (point 5) : part de chaque tiers payant, avec son
                                                     * taux, telle que le calcul du net (touche Entree) l'a rendue ;
                                                     * rempli par VenteCtr.afficherDetailTp, aucun calcul ici */
                                                    xtype: 'component',
                                                    itemId: 'detailTp',
                                                    hidden: true,
                                                    cls: 'vente-detail-tp',
                                                    margin: '0 0 4 0',
                                                    html: ''
                                                },
                                                {
                                                    /* cas 1 du 03/11 : net des lignes cochées « C » ; montré par le
                                                     * contrôleur en vente assurance quand KEY_LIGNE_COMPTANT_VO = 1 */
                                                    xtype: 'displayfield',
                                                    fieldLabel: 'DONT COMPTANT :',
                                                    labelWidth: 165,
                                                    itemId: 'montantComptant',
                                                    hidden: true,
                                                    value: 0,
                                                    fieldStyle: "color:#b26a00;font-size:1.2em;font-weight: bold;",
                                                    margin: '0 0 2 0',
                                                    renderer: function (v) {
                                                        return Ext.util.Format.number(v, '0,000.') + ' CFA';
                                                    }
                                                },
                                                {
                                                    xtype: 'displayfield',
                                                    fieldLabel: 'DONT PART CLIENT :',
                                                    labelWidth: 165,
                                                    itemId: 'montantPartClient',
                                                    hidden: true,
                                                    value: 0,
                                                    fieldStyle: "color:#1b5e20;font-size:1.2em;font-weight: bold;",
                                                    margin: '0 0 2 0',
                                                    renderer: function (v) {
                                                        return Ext.util.Format.number(v, '0,000.') + ' CFA';
                                                    }
                                                },

                                                {
                                                    xtype: 'combobox',
                                                    labelWidth: 165,
                                                    fieldLabel: 'TYPE R&Egrave;GLEMENT',
                                                    itemId: 'typeReglement',
                                                    store: store_typereglement,
                                                    valueField: 'lgTYPEREGLEMENTID',
                                                    displayField: 'strNAME',
                                                    /* Logo de l'operateur (resources/images/modes/<NOM>.png) dans la
                                                       liste deroulante, et dans le champ une fois le mode choisi.
                                                       Sans fichier, l'image est masquee et le libelle reste seul. */
                                                    listConfig: {
                                                        getInnerTpl: function () {
                                                            return '<div style="display:flex;align-items:center;gap:8px;">'
                                                                    + '<img src="resources/images/modes/{[String(values.strNAME || \'\').normalize(\'NFD\').toUpperCase().replace(/[^A-Z0-9]/g, \'\')]}.png" alt="" '
                                                                    + 'onerror="this.style.visibility=\'hidden\'" style="width:22px;height:22px;border-radius:50%;"/>'
                                                                    + '<span>{strNAME}</span></div>';
                                                        }
                                                    },
                                                    listeners: {
                                                        change: function (combo) {
                                                            if (!combo.inputEl) {
                                                                return;
                                                            }
                                                            var rec = combo.findRecordByValue(combo.getValue());
                                                            var nom = rec ? String(rec.get('strNAME') || '').normalize('NFD').toUpperCase().replace(/[^A-Z0-9]/g, '') : '';
                                                            // le theme de la caisse pose des fonds en !important : le logo doit l'etre aussi
                                                            var poser = function (proprietes) {
                                                                if (combo.isDestroyed || !combo.inputEl) {
                                                                    return;
                                                                }
                                                                Ext.Object.each(proprietes, function (k, v) {
                                                                    combo.inputEl.dom.style.setProperty(k, v, 'important');
                                                                });
                                                            };
                                                            var image = new Image();
                                                            image.onload = function () {
                                                                poser({'background-image': 'url(resources/images/modes/' + nom + '.png)', 'background-repeat': 'no-repeat', 'background-position': '4px center', 'background-size': '22px 22px', 'padding-left': '32px'});
                                                            };
                                                            image.onerror = function () {
                                                                poser({'background-image': 'none', 'padding-left': '4px'});
                                                            };
                                                            if (nom) {
                                                                image.src = 'resources/images/modes/' + nom + '.png';
                                                            } else {
                                                                image.onerror();
                                                            }
                                                        }
                                                    },
                                                    editable: false,
                                                    queryMode: 'remote',
                                                    emptyText: 'Choisir un type de reglement...',
                                                    height: 30,
                                                    pageSize: null,
                                                    typeAhead: false,
                                                    enableKeyEvents: true,
                                                    minChars: 3,
                                                    margin: '0 0 3 0',
                                                    triggerAction: 'all'
                                                },
                                                {
                                                    /* retour du 04/12 (point 4) : le client associe se change (meme
                                                     * bouton, « CHANGER LE CLIENT ») ou se retire (« RETIRER », confirme
                                                     * dans le bouton) avant la cloture. La ligne est montree et cachee
                                                     * avec le bouton, aux memes moments qu'avant. */
                                                    xtype: 'container',
                                                    itemId: 'ligneClientComptant',
                                                    layout: {type: 'hbox', align: 'stretch'},
                                                    margin: '0 0 3 0',
                                                    items: [
                                                        {
                                                            /* Vente comptant en especes : associer un client standard
                                                             * (facultatif) — les autres modes le demandent deja d'office. */
                                                            xtype: 'button',
                                                            itemId: 'btnClientComptant',
                                                            text: 'ASSOCIER UN CLIENT',
                                                            iconCls: 'addicon',
                                                            cls: 'btn-primaryb',
                                                            tooltip: 'Associer un client standard a cette vente en especes (facultatif)',
                                                            /* pleine largeur de la carte reglement (retour lot 3) */
                                                            flex: 1,
                                                            /* la ligne suit le bouton : cache, il ne laisse aucun vide */
                                                            listeners: {
                                                                show: function (b) {
                                                                    b.ownerCt.show();
                                                                },
                                                                hide: function (b) {
                                                                    b.ownerCt.hide();
                                                                }
                                                            }
                                                        },
                                                        {
                                                            xtype: 'button',
                                                            itemId: 'btnRetirerClientComptant',
                                                            text: 'RETIRER',
                                                            cls: 'btn-primaryb',
                                                            tooltip: 'Retirer le client de cette vente (second clic pour confirmer)',
                                                            hidden: true,
                                                            width: 120,
                                                            margin: '0 0 0 4'
                                                        }
                                                    ]
                                                }
                                            ]
                                        },
                                        {
                                            xtype: 'container',
                                            layout: {type: 'vbox', align: 'stretch'},
                                            defaultType: 'textfield',
                                            itemId: 'cbContainer',
                                            border: true,
                                            hidden: true,
                                            style: 'border-bottom:1px #9999ff solid;padding-bottom:3px;',
                                            bodyPadding: 2,
                                            margin: '5 0 5 0',
                                            items: [
                                                {
                                                    itemId: 'refCb',
                                                    margin: '0 0 4 0',
                                                    labelWidth: 85,
                                                    height: 30,
                                                    fieldLabel: 'REFERENCE'
                                                },
                                                {
                                                    itemId: 'banque',
                                                    margin: '0 0 4 0',
                                                    labelWidth: 85,
                                                    height: 30,
                                                    fieldLabel: 'BANQUE'
                                                },
                                                {
                                                    itemId: 'lieuxBanque',
                                                    labelWidth: 85,
                                                    margin: '0 0 4 0',
                                                    height: 30,
                                                    fieldLabel: 'LIEU'
                                                }


                                            ]
                                        },
                                        {
                                            xtype: 'container',
                                            layout: {type: 'vbox', align: 'stretch'},
                                            itemId: 'encaissement',
                                            defaultType: 'textfield',
                                            margin: '0 0 2 0',
                                            items: [
                                                {
                                                    /* Retours du 25/10 (point 2) : points du client inscrit a la fidelite ;
                                                     * « Utiliser » retire leur valeur du net (second mode « Points fidelite »). */
                                                    xtype: 'container',
                                                    itemId: 'fideliteVente',
                                                    hidden: true,
                                                    layout: {type: 'hbox', align: 'middle'},
                                                    cls: 'vp-fidelite',
                                                    style: 'background:#eef7f2;border:1px solid #9fd3b8;border-radius:8px;padding:4px 10px;',
                                                    margin: '0 0 8 0',
                                                    items: [
                                                        {xtype: 'component', itemId: 'fideliteSolde', flex: 1, html: ''},
                                                        {xtype: 'checkbox', itemId: 'utiliserPoints', boxLabel: 'Utiliser', disabled: true, margin: '0 0 0 8'}
                                                    ]
                                                },
                                                {
                                                    /* Ticket monnaie (lot 6) : tickets en cours du client de la vente ; « Utiliser » les
                                                     * met en second mode « Ticket monnaie » (le serveur debite sous verrou a la cloture). */
                                                    xtype: 'container',
                                                    itemId: 'ticketMonnaieDispo',
                                                    hidden: true,
                                                    layout: {type: 'hbox', align: 'middle'},
                                                    style: 'background:#fff8e6;border:1px solid #e8c77a;border-radius:8px;padding:4px 10px;',
                                                    margin: '0 0 8 0',
                                                    items: [
                                                        {xtype: 'component', itemId: 'tmDispoSolde', flex: 1, html: ''},
                                                        {xtype: 'component', itemId: 'tmDispoEspeces', hidden: true, html: 'en espèces seulement', margin: '0 0 0 8', style: 'white-space:nowrap;color:#7a5a12'},
                                                        {xtype: 'checkbox', itemId: 'utiliserTicketMonnaie', boxLabel: 'Utiliser', disabled: true, margin: '0 0 0 8'}
                                                    ]
                                                },
                                                {
                                                    xtype: 'numberfield',
                                                    hideTrigger: true,
                                                    itemId: 'montantRecu',
                                                    fieldLabel: 'MONTANT RECU',
                                                    labelClsExtra: 'pc-label-cash', // ← important
                                                    listeners: {// fallback si labelClsExtra absent
                                                        afterrender: function (f) {
                                                            f.labelEl && f.labelEl.addCls('pc-label-cash');
                                                        }
                                                    },
                                                    labelStyle: 'height:44px;line-height:44px;white-space:nowrap', // label plus haut
                                                    fieldStyle: 'height:44px;line-height:44px;padding:8px 10px', // input plus haut
                                                    inputAttrTpl: 'style="height:44px"',
                                                    emptyText: 'Montant reçu',
                                                    cls: 'vp-field-recu',
                                                    height: 50,
                                                    labelWidth: 175,
                                                    regex: /[0-9.]/,
                                                    /* marge sous le champ : le halo du battement ne doit pas
                                                     * chevaucher le bouton mobile ni la ligne MONNAIE */
                                                    margin: '0 0 14 0',
                                                    minValue: 0,
                                                    value: 0,
//                                    readOnly: true,
                                                    enableKeyEvents: true,
                                                    selectOnFocus: true

                                                },

                                                {
                                                    /* Retour du 03/12 : le bouton du second mode (avec le logo de l'operateur) et
                                                     * le montant de ce mode tiennent sur UNE ligne ; empiles, ils ajoutaient 40 px
                                                     * et faisaient defiler l'encaissement. */
                                                    xtype: 'container',
                                                    itemId: 'ligneExtra',
                                                    layout: {type: 'hbox', align: 'middle'},
                                                    margin: '0 0 4 0',
                                                    items: [
                                                        {
                                                            xtype: 'button',
                                                            itemId: 'btnExtraMode',
                                                            text: 'Associer un autre paiement mobile',
                                                            tooltip: 'Répartir le paiement entre deux modes mobiles',
                                                            // Retours du 12/09 : une icone sur le bouton mobile money
                                                            icon: 'resources/images/icons/fam/paiement-mobile.png',
                                                            hidden: true,
                                                            cls: 'vp-btn-extra',
                                                            height: 36,
                                                            margin: '0 6 0 0'
                                                        },

                                                        {
                                                            xtype: 'numberfield',
                                                            hideTrigger: true,
                                                            itemId: 'montantExtra',
                                                            hidden: true,
                                                            fieldLabel: '',
                                                            /* même gabarit que MONTANT RECU : cadre arrondi,
                                                             * intérieur orange (part mobile) via vp-field-extra */
                                                            cls: 'vp-field-extra',
                                                            height: 36,
                                                            fieldStyle: 'height:36px;padding:4px 10px',
                                                            labelWidth: 130,
                                                            regex: /[0-9.]/,
                                                            flex: 1,
                                                            margin: 0,
                                                            minValue: 0,
                                                            value: 0,
                                                            readOnly: true,
                                                            enableKeyEvents: true,
                                                            selectOnFocus: true

                                                        }
                                                    ],
                                                    /* Retour du 03/12 : quand la ligne du second mode apparait (ou disparait), la grille
                                                     * des articles est rajustee (fitGridToPanel du controleur, comme a l'ouverture) : l'ecran
                                                     * tient dans le panneau central et la vue ne defile pas. */
                                                    listeners: {
                                                        afterlayout: function (ligne) {
                                                            const h = ligne.getHeight();
                                                            if (h === ligne._hauteurVue) {
                                                                return;
                                                            }
                                                            ligne._hauteurVue = h;
                                                            Ext.defer(function () {
                                                                const ctr = testextjs.app.getController('VenteCtr'),
                                                                        grille = ctr && ctr.getVnogrid && ctr.getVnogrid();
                                                                if (grille && !grille.isDestroyed && ctr._gridFillMode) {
                                                                    ctr.fitGridToPanel(grille);
                                                                }
                                                            }, 1);
                                                        }
                                                    }
                                                },
                                                {
                                                    /* suite du plan du 27/12, point 3 (KEY_CODE_TRANSACTION_MOBILE) : 4 derniers
                                                     * caracteres du numero de transaction, un champ par part mobile money */
                                                    xtype: 'container',
                                                    itemId: 'codesMobile',
                                                    hidden: true,
                                                    layout: {type: 'hbox', align: 'middle'},
                                                    margin: 0,
                                                    defaults: {xtype: 'textfield', flex: 1, hidden: true, height: 28,
                                                        /* 88 : a deux operateurs, chaque champ garde de quoi lire ses 4 caracteres */
                                                        labelWidth: 88, labelStyle: 'white-space:nowrap;overflow:hidden;text-overflow:ellipsis',
                                                        enableKeyEvents: true, selectOnFocus: true,
                                                        emptyText: '4 derniers', msgTarget: 'side',
                                                        fieldStyle: 'text-transform:uppercase;font-weight:700;letter-spacing:2px;height:28px'},
                                                    items: [{itemId: 'codeMobile'}, {itemId: 'codeMobileExtra', margin: '0 0 0 8'}]
                                                },
                                                {
                                                    xtype: 'displayfield',
                                                    labelWidth: 130,
                                                    margin: '10 0 2 0',
                                                    fieldLabel: 'MONNAIE:',
                                                    itemId: 'montantRemis',
                                                    renderer: function (v) {
                                                        return Ext.util.Format.number(v, '0,000.') + ' CFA';
                                                    },
                                                    fieldStyle: "color:blue;font-size:1.5em;font-weight: bold;",
                                                    value: 0,
                                                    align: 'right'
                                                },
                                                {
                                                    /* Ticket monnaie (lot 3) : la petite monnaie qui manque devient un
                                                     * ticket. Volet integre, jamais de fenetre : il se deplie sous la
                                                     * MONNAIE et la confirmation est dans le bouton « Valider vente +
                                                     * ticket ». Visible seulement si la creation est activee, en especes
                                                     * seules, avec de la monnaie a rendre. */
                                                    xtype: 'container',
                                                    itemId: 'ticketMonnaieVolet',
                                                    hidden: true,
                                                    layout: {type: 'vbox', align: 'stretch'},
                                                    margin: '0 0 2 0',
                                                    items: [
                                                        {
                                                            xtype: 'button',
                                                            itemId: 'tmOuvrir',
                                                            text: 'Monnaie manquante\u2026',
                                                            tooltip: 'La monnaie manque : garder le reste en ticket monnaie (raccourci : F7)',
                                                            raccourci: 'F7', /* retour du 05/12 : raccourci affiche dans le bouton */
                                                            listeners: {afterrender: function (b) { window.PrestigeRaccourci.poser(b); }},
                                                            cls: 'vp-btn-extra',
                                                            height: 28
                                                        },
                                                        {
                                                            xtype: 'container',
                                                            itemId: 'tmPanneau',
                                                            hidden: true,
                                                            cls: 'vp-ticket-monnaie',
                                                            style: 'background:#fff8e6;border:1px solid #e0b44c;border-radius:8px;padding:2px 8px;',
                                                            layout: {type: 'vbox', align: 'stretch'},
                                                            defaults: {labelWidth: 130},
                                                            items: [
                                                                {xtype: 'displayfield', itemId: 'tmDue', fieldLabel: 'Monnaie due', value: 0, margin: '0 0 0 0',
                                                                    renderer: function (v) {
                                                                        return Ext.util.Format.number(v || 0, '0,000.') + ' CFA';
                                                                    }},
                                                                {xtype: 'numberfield', itemId: 'tmRemis', fieldLabel: 'Remis au client', hideTrigger: true,
                                                                    allowDecimals: false, minValue: 0, value: 0, enableKeyEvents: true, selectOnFocus: true,
                                                                    margin: '0 0 2 0'},
                                                                {xtype: 'displayfield', itemId: 'tmTicket', fieldLabel: 'Ticket monnaie', value: 0,
                                                                    fieldStyle: 'color:#b36b00;font-weight:bold;font-size:1.2em;', margin: '0 0 0 0',
                                                                    renderer: function (v) {
                                                                        return Ext.util.Format.number(v || 0, '0,000.') + ' CFA';
                                                                    }},
                                                                {
                                                                    /* approbation au-dela du plafond : une seule ligne, sans fenetre. Retour du 03/12 :
                                                                     * le responsable scanne son badge (code PIN ensuite si le parametre le demande),
                                                                     * ou tape son code PIN seul (unique : il dit qui approuve), dans l'un ou l'autre
                                                                     * champ ; ni identifiant ni mot de passe. Le contenu du
                                                                     * badge porte un secret : champ masque. */
                                                                    xtype: 'container', itemId: 'tmApprobation', hidden: true,
                                                                    layout: {type: 'hbox'}, margin: '0 0 2 0',
                                                                    items: [
                                                                        {xtype: 'textfield', itemId: 'tmApprobBadge', flex: 3, emptyText: 'Badge du responsable, ou son code PIN',
                                                                            inputType: 'password', enableKeyEvents: true, margin: '0 4 0 0',
                                                                            inputAttrTpl: 'autocomplete="off"'},
                                                                        {xtype: 'textfield', itemId: 'tmApprobPin', flex: 1, emptyText: 'Code PIN',
                                                                            inputType: 'password', enableKeyEvents: true, maxLength: 4, enforceMaxLength: true,
                                                                            inputAttrTpl: 'autocomplete="off" inputmode="numeric"'}
                                                                    ]
                                                                },
                                                                {xtype: 'component', itemId: 'tmMessage', html: '', hidden: true,
                                                                    style: 'color:#c0392b;font-weight:bold;', margin: '0 0 2 0'},
                                                                {
                                                                    xtype: 'container', itemId: 'tmBoutons', layout: {type: 'hbox'}, margin: '0',
                                                                    items: [
                                                                        {xtype: 'button', itemId: 'tmTout', text: 'Tout en ticket', flex: 1, height: 24,
                                                                            tooltip: 'Tout conserver en ticket : rien n\u2019est remis', margin: '0 4 0 0'},
                                                                        {xtype: 'button', itemId: 'tmAnnuler', text: 'Annuler (\u00c9chap)', flex: 1, height: 24}
                                                                    ]
                                                                }
                                                            ]
                                                        }
                                                    ]
                                                },

                                                {
                                                    xtype: 'checkbox',
                                                    labelWidth: 130,
                                                    margin: '0 0 2 0',
                                                    hidden: true,
                                                    fieldLabel: 'Vente sans bon',
                                                    itemId: 'sansBon'
                                                },

                                                {
                                                    xtype: 'displayfield',
                                                    labelWidth: 130,
                                                    fieldLabel: 'Derni&egrave;re Monnaie',
                                                    itemId: 'dernierMonnaie',
                                                    fieldStyle: "color:blue;font-size:1.5em;font-weight: bold;",
                                                    value: 0,
                                                    renderer: function (v) {
                                                        return Ext.util.Format.number(v, '0,000.') + ' CFA';
                                                    },
                                                    align: 'right'
                                                },
                                                {
                                                    /* Ticket monnaie : numero et montant du dernier ticket cree */
                                                    xtype: 'component',
                                                    itemId: 'tmDernier',
                                                    hidden: true,
                                                    html: '',
                                                    style: 'color:#b36b00;font-weight:bold;'
                                                }
                                            ]
                                        },
                                        {
                                            /* Actions de la vente : toolbar verticale du rail
                                             * (sélecteurs contrôleur : #contenu [xtype=toolbar] #btnX) */
                                            xtype: 'toolbar',
                                            ui: 'footer',
                                            cls: 'vp-actions',
                                            layout: {type: 'vbox', align: 'stretch'},
                                            margin: '8 0 0 0',
                                            items: [
                                                {
                                                    text: 'TERMINER LA VENTE',
                                                    itemId: 'btnCloture',
                                                    iconCls: 'ic7 ic7-terminer', /* plan du 21/11, point 7.1 */
                                                    scope: this,
                                                    height: 42,
                                                    cls: 'btn-primary',
                                                    /* retour du 05/12 : raccourci affiche dans le bouton */
                                                    raccourci: 'Entrée',
                                                    tooltip: 'Raccourci : Entrée dans « Montant reçu »',
                                                    listeners: {afterrender: function (b) { window.PrestigeRaccourci.poser(b); }}
                                                }, {
                                                    text: 'CLOTURER LA PRE-VENTE',
                                                    itemId: 'btnClosePrevente',
                                                    tooltip: 'Raccourci : F2', /* plan du 29/11, point 10 */
                                                    raccourci: 'F2', /* retour du 05/12 */
                                                    listeners: {afterrender: function (b) { window.PrestigeRaccourci.poser(b); }},
                                                    //cls: 'btn-prevente',
                                                    hidden: true,
                                                    height: 42,
                                                    iconCls: 'icon-clear-group',
                                                    cls: 'btn-primary',
                                                    scope: this
                                                }, {
                                                    text: 'METTRE EN ATTENTE',
                                                    itemId: 'btnStandBy',
                                                    iconCls: 'ic7 ic7-attente', /* plan du 21/11, point 7.1 */
                                                    scope: this,
                                                    height: 38,
                                                    cls: 'btn-primarya'
                                                },
                                                {
                                                    /* retours du 10/10 (14) : fiche client (ordonnances) du client de la vente, en fenetre */
                                                    text: 'FICHE CLIENT',
                                                    itemId: 'btnFicheClient',
                                                    hidden: true,
                                                    iconCls: 'ic7 ic7-fiche', /* plan du 21/11, point 7.1 (retour du 22/11 : icones restantes) */
                                                    height: 38,
                                                    cls: 'btn-primarya',
                                                    tooltip: 'Fiche du client de la vente : allergies, terrains, mesures, consommation'
                                                },
                                                {
                                                    text: 'AFFICHER NET A PAYER',
                                                    itemId: 'netBtn',
                                                    iconCls: 'ic7 ic7-afficheur', /* plan du 21/11, point 7.1 (retour du 22/11 : icones restantes) */
                                                    scope: this,
                                                    height: 38,
                                                    cls: 'btn-primarya',
                                                    /* retour du 05/12 : raccourci affiche dans le bouton */
                                                    raccourci: 'Entrée',
                                                    tooltip: 'Raccourci : Entrée dans « Produit » vide',
                                                    listeners: {afterrender: function (b) { window.PrestigeRaccourci.poser(b); }}

                                                },
                                                {
                                                    text: 'RETOUR',
                                                    itemId: 'btnGoBack',
                                                    iconCls: 'ic7 ic7-retour', /* plan du 21/11, point 7.1 (retour du 22/11 : icones restantes) */
                                                    scope: this,
                                                    height: 38,
                                                    cls: 'btn-secondary'
                                                }
                                            ]
                                        }
                                    ]
                                }
                            ]
                        }
                    ]
                }
            ]

        });
        me.callParent(arguments);
    },

    /* ------------------------------------------------------------------------------------------------------
     * Cas 2 du 03/11/2026 : prix et taux de reference par tiers-payant, saisis dans la grille (disposition B).
     * Rien de tout ceci n'existe tant que le controleur ne l'appelle pas : avec KEY_PRIX_REF_CAISSE a 0, ou en
     * vente comptant / carnet, la grille est strictement celle d'aujourd'hui (aucune colonne creee, C.CIP inchange).
     * ------------------------------------------------------------------------------------------------------ */

    /** Les groupes de colonnes P.REF | TAUX en place, par identifiant de tiers-payant. */
    tiersPayantsDesColonnesReferenceTp: function () {
        const grille = this.down('#venteGrid');
        if (!grille) {
            return [];
        }
        return grille.headerCt.items.getRange().filter(function (c) {
            return !!c.groupeReferenceTp;
        }).map(function (c) {
            return c.groupeReferenceTp;
        });
    },

    /**
     * Construit (ou reconstruit) un groupe de colonnes par tiers-payant de la vente, entre P.U et MONTANT.
     * tiersPayants : [{tpId, libelle}] dans l'ordre de priorite. Les groupes deja en place pour les memes
     * tiers-payants, dans le meme ordre, sont gardes ; sinon tout est refait.
     */
    construireColonnesReferenceTp: function (tiersPayants) {
        const me = this, grille = me.down('#venteGrid');
        if (!grille || !grille.rendered) {
            return;
        }
        const voulus = (tiersPayants || []).map(function (t) {
            return t.tpId + '|' + t.libelle;
        }).join(';');
        const enPlace = me.tiersPayantsDesColonnesReferenceTp().map(function (t) {
            return t.tpId + '|' + t.libelle;
        }).join(';');
        if (voulus === enPlace) {
            return;
        }
        me.retirerColonnesReferenceTp(true);
        if (!tiersPayants || !tiersPayants.length) {
            return;
        }
        const entete = grille.headerCt;
        const montant = entete.items.findBy(function (c) {
            return c.dataIndex === 'intPRICE';
        });
        let position = montant ? entete.items.indexOf(montant) : entete.items.getCount() - 1;
        // C.CIP a 140 px (13 caracteres : le code reste lisible en entier), DESIGNATION garde une largeur minimale ; tout est remis en
        // place au retrait des groupes. QD et QS ont leur largeur fixe (48 px) dans tous les cas depuis le 05/11.
        me.fixerLargeurReferenceTp(entete, 'intCIP', 140);
        const designation = entete.items.findBy(function (c) {
            return c.dataIndex === 'strNAME';
        });
        if (designation && !designation.minWidth) {
            designation.minWidthReferenceTp = true;
            designation.minWidth = 170;
        }
        Ext.each(tiersPayants, function (tp) {
            entete.insert(position++, me.groupeColonnesReferenceTp(tp));
        });
        if (!me.ajustementReferenceTpBranche) {
            // retour du 05/11 : un prix de reference n'est jamais coupé (« 1.2… ») ; apres chaque rendu des lignes, une
            // colonne P.REF / TAUX trop etroite pour son contenu est elargie juste assez
            me.ajustementReferenceTpBranche = true;
            grille.getView().on({
                refresh: me.ajusterLargeursReferenceTp,
                itemupdate: me.ajusterLargeursReferenceTp,
                itemadd: me.ajusterLargeursReferenceTp,
                scope: me,
                buffer: 60
            });
        }
        grille.getView().refresh();
    },

    /** Elargit une colonne P.REF / TAUX dont un contenu deborde (jamais de points de suspension sur un prix). */
    ajusterLargeursReferenceTp: function () {
        const me = this, grille = me.down('#venteGrid');
        if (!grille || !grille.rendered || grille.isDestroyed) {
            return;
        }
        const racine = grille.getView().getEl();
        if (!racine) {
            return;
        }
        Ext.each(grille.headerCt.getGridColumns(), function (col) {
            if (col.tdCls !== 'vp-ref-cellule' || !col.rendered) {
                return;
            }
            let largeur = col.getWidth(), voulue = largeur;
            Ext.each(Ext.query('.x-grid-cell-' + col.getId() + ' .x-grid-cell-inner', racine.dom), function (cellule) {
                if (cellule.scrollWidth > cellule.clientWidth) {
                    voulue = Math.max(voulue, largeur + cellule.scrollWidth - cellule.clientWidth + 2);
                }
            });
            if (voulue > largeur) {
                col.setWidth(voulue);
            }
        });
    },

    /** Fixe la largeur d'une colonne a flex, en gardant son flex d'origine pour le retrait. */
    fixerLargeurReferenceTp: function (entete, dataIndex, largeur) {
        const col = entete.items.findBy(function (c) {
            return c.dataIndex === dataIndex;
        });
        if (!col) {
            return;
        }
        if (col.flex) {
            col.flexReferenceTp = col.flex;
        }
        col.flex = null;
        col.setWidth(largeur);
    },

    /** Rend a une colonne son flex d'origine. */
    rendreLargeurReferenceTp: function (entete, dataIndex) {
        const col = entete.items.findBy(function (c) {
            return c.dataIndex === dataIndex;
        });
        if (col && col.flexReferenceTp) {
            col.width = null;
            col.flex = col.flexReferenceTp;
            delete col.flexReferenceTp;
        }
    },

    /** Un groupe « libelle du tiers-payant » -> P.REF | TAUX (80 et 60 px), editables. */
    groupeColonnesReferenceTp: function (tp) {
        const me = this;
        const colonne = function (champ, texte, info, largeur) {
            return {
                text: texte,
                width: largeur,
                align: 'right',
                sortable: false,
                menuDisabled: true,
                hideable: false,
                draggable: false,
                resizable: false,
                tdCls: 'vp-ref-cellule',
                tooltip: info,
                referenceTp: {tpId: tp.tpId, libelle: tp.libelle, champ: champ},
                renderer: function (valeur, meta, enregistrement) {
                    return me.rendreCelluleReferenceTp(enregistrement, tp.tpId, champ, meta);
                },
                editor: {
                    xtype: 'numberfield',
                    allowDecimals: false,
                    allowBlank: true,
                    hideTrigger: true,
                    keyNavEnabled: false,
                    mouseWheelEnabled: false,
                    selectOnFocus: true,
                    maskRe: /[0-9]/,
                    listeners: {
                        /* Entree valide, Echap annule ; un clic ailleurs abandonne la saisie (le controleur ne
                         * garde que les validations par Entree). */
                        specialkey: function (champTexte, e) {
                            champTexte.valideParEntree = (e.getKey() === e.ENTER);
                        },
                        focus: function (champTexte) {
                            champTexte.valideParEntree = false;
                        }
                    }
                }
            };
        };
        // libelle long coupe par des points de suspension dans son groupe (140 px), nom complet en info-bulle
        const libelle = Ext.String.htmlEncode(tp.libelle || '');
        return {
            text: '<span class="vp-ref-groupe-texte" data-qtip="' + libelle + '">' + libelle + '</span>',
            groupeReferenceTp: {tpId: tp.tpId, libelle: tp.libelle},
            // largeur fixee a la somme des deux colonnes : sans elle, l'en-tete s'elargit a la longueur du libelle
            width: 140,
            menuDisabled: true,
            sortable: false,
            draggable: false,
            cls: 'vp-ref-groupe',
            columns: [
                colonne('valeur', 'P.REF', 'Prix de référence pour ce tiers-payant (de 5 au prix de vente)', 80),
                colonne('taux', 'TAUX', 'Taux pour ce tiers-payant et ce produit (5 à 100)', 60)
            ]
        };
    },

    /** La reference de la ligne pour un tiers-payant, telle que le serveur l'a envoyee (ou null). */
    referenceTpDeLaLigne: function (enregistrement, tpId) {
        const refs = enregistrement ? enregistrement.get('referencesTp') : null;
        if (!Ext.isArray(refs)) {
            return null;
        }
        for (let i = 0; i < refs.length; i++) {
            if (refs[i] && refs[i].tpId === tpId) {
                return refs[i];
            }
        }
        return null;
    },

    /** Gris italique = valeur par defaut (rien d'enregistre) ; violet = reference de la fiche article. */
    rendreCelluleReferenceTp: function (enregistrement, tpId, champ, meta) {
        const ref = this.referenceTpDeLaLigne(enregistrement, tpId);
        if (!ref) {
            return '';
        }
        if (meta) {
            // retour du 10/11 : l'assurance qui passe en premier sur la ligne (100 %) a son propre style
            meta.tdCls = (meta.tdCls ? meta.tdCls + ' ' : '')
                    + (ref.premier && champ === 'taux' ? 'vp-ref-premier' : (ref.defaut ? 'vp-ref-defaut' : 'vp-ref-fiche'));
        }
        if (champ === 'taux') {
            return Ext.util.Format.number(ref.taux, '0');
        }
        return Ext.util.Format.number(ref.valeur, '0,000.');
    },

    /** Retire les groupes et rend a C.CIP et DESIGNATION leur largeur d'origine. */
    retirerColonnesReferenceTp: function (sansRafraichir) {
        const me = this, grille = me.down('#venteGrid');
        if (!grille || !grille.rendered) {
            return;
        }
        const entete = grille.headerCt;
        const groupes = entete.items.getRange().filter(function (c) {
            return !!c.groupeReferenceTp;
        });
        if (!groupes.length) {
            return;
        }
        Ext.each(groupes, function (g) {
            entete.remove(g, true);
        });
        Ext.each(['intCIP'], function (dataIndex) {
            me.rendreLargeurReferenceTp(entete, dataIndex);
        });
        const designation = entete.items.findBy(function (c) {
            return c.dataIndex === 'strNAME';
        });
        if (designation && designation.minWidthReferenceTp) {
            designation.minWidth = undefined;
            delete designation.minWidthReferenceTp;
        }
        me.afficherMessageReferenceTp(null);
        me.afficherRappelReferenceTp(false);
        if (!sansRafraichir) {
            entete.updateLayout();
            grille.getView().refresh();
        }
    },

    /**
     * Message sous la grille (refus en rouge, enregistrement en vert) ; null le retire. Cree a la demande.
     * erreur === 'question' : question en attente d'une reponse au clavier (retour du 10/11).
     * erreur === 'attention' : saisie enregistree, mais la part est limitee au reste de la ligne (demande du 22/12).
     */
    afficherMessageReferenceTp: function (texte, erreur) {
        const me = this, conteneur = me.down('#gridContainer'), grille = me.down('#venteGrid');
        let message = me.down('#messageReferenceTp');
        if (!texte) {
            if (message) {
                message.hide();
            }
            return;
        }
        if (!message) {
            if (!conteneur || !grille) {
                return;
            }
            message = conteneur.insert(conteneur.items.indexOf(grille) + 1, {
                xtype: 'component', itemId: 'messageReferenceTp', cls: 'vp-ref-message', margin: '0 0 5 0'
            });
        }
        message.removeCls(['vp-ref-message-ko', 'vp-ref-message-ok', 'vp-ref-message-question', 'vp-ref-message-attention']);
        if (erreur === 'question') {
            message.addCls('vp-ref-message-question');
            message.update('? ' + Ext.String.htmlEncode(texte));
        } else if (erreur === 'attention') {
            message.addCls('vp-ref-message-attention');
            message.update('⚠ ' + Ext.String.htmlEncode(texte));
        } else {
            message.addCls(erreur ? 'vp-ref-message-ko' : 'vp-ref-message-ok');
            message.update((erreur ? '✖ ' : '✔ ') + Ext.String.htmlEncode(texte));
        }
        message.show();
        me.messageReferenceTpARemontrer = !!erreur && erreur !== 'question';
        if (erreur) {
            me.montrerMessageReferenceTp(message);
        }
    },

    /** Vrai si la question des 100 % est a l'ecran : sans elle, Entree ne confirme rien. */
    questionReferenceTpAffichee: function () {
        const message = this.down('#messageReferenceTp');
        return !!message && message.isVisible() && message.hasCls('vp-ref-message-question');
    },

    /**
     * Demande du 22/12 : sur un petit ecran, le message est sous le bas de la page ; la page defile juste assez pour le
     * montrer (refus, question, avertissement). Message deja visible : rien ne bouge. Rend vrai si la page a defile.
     */
    montrerMessageReferenceTp: function (message) {
        const dom = message.getEl() && message.getEl().dom;
        let zone = dom && dom.parentNode;
        while (zone && zone !== document.body && !(zone.scrollHeight > zone.clientHeight + 1
                && /auto|scroll/.test(window.getComputedStyle(zone).overflowY))) {
            zone = zone.parentNode;
        }
        if (!zone || zone === document.body) {
            return false;
        }
        const manque = dom.getBoundingClientRect().bottom + 6 - zone.getBoundingClientRect().bottom;
        const avant = zone.scrollTop;
        if (manque > 0) {
            zone.scrollTop += manque;
        }
        return zone.scrollTop !== avant;
    },

    /**
     * Apres un refus ou un avertissement, la liste se recharge et le curseur revient au champ produit : la page peut
     * remonter et cacher le message. Il est remontre une fois, apres ce rechargement.
     */
    remontrerMessageReferenceTp: function () {
        const me = this;
        if (!me.messageReferenceTpARemontrer) {
            return;
        }
        me.messageReferenceTpARemontrer = false;
        Ext.defer(function () {
            const message = me.isDestroyed ? null : me.down('#messageReferenceTp');
            if (message && message.isVisible()) {
                me.montrerMessageReferenceTp(message);
            }
        }, 180);
    },

    /**
     * Libelle discret sous la grille : legende des couleurs et, tant que KEY_PRIX_REF_BASE_PAR_TP vaut 0, rappel de la
     * regle du minimum (Q2.5). A 1 (regleMinimum faux), chaque tiers-payant est calcule sur son propre prix de
     * reference : le rappel disparait, la legende reste.
     */
    afficherRappelReferenceTp: function (visible, regleMinimum) {
        const me = this, conteneur = me.down('#gridContainer'), grille = me.down('#venteGrid');
        let rappel = me.down('#rappelReferenceTp');
        if (!visible) {
            if (rappel) {
                rappel.hide();
            }
            return;
        }
        const texte = 'Gris italique = valeur par défaut, non enregistrée · Violet = référence de la fiche article, ou saisie sur cette vente (écrite sur la fiche à la validation) · '
                + 'Entrée valide, Échap annule'
                + (regleMinimum === false ? ''
                        : ' · Avec plusieurs tiers-payants, le calcul retient le plus petit des prix de référence de la vente.');
        if (!rappel) {
            if (!conteneur || !grille) {
                return;
            }
            const message = me.down('#messageReferenceTp');
            rappel = conteneur.insert(conteneur.items.indexOf(message || grille) + 1, {
                xtype: 'component', itemId: 'rappelReferenceTp', cls: 'vp-ref-rappel', margin: '0 0 5 0', html: texte
            });
        } else if (rappel.texteRappel !== texte) {
            rappel.update(texte);
        }
        rappel.texteRappel = texte;
        rappel.show();
    },

    /** Cellule marquee en rouge un court instant apres un refus. */
    marquerCelluleReferenceTp: function (enregistrement, colonne) {
        const grille = this.down('#venteGrid');
        if (!grille || !enregistrement || !colonne) {
            return;
        }
        const cellule = grille.getView().getCell(enregistrement, colonne);
        if (cellule) {
            // un refus qui suit un autre de pres garde son marquage : le minuteur precedent est annule
            if (cellule.dom.minuteurReferenceTp) {
                clearTimeout(cellule.dom.minuteurReferenceTp);
            }
            cellule.addCls('vp-ref-erreur');
            cellule.dom.minuteurReferenceTp = Ext.defer(function () {
                if (cellule.dom) {
                    cellule.dom.minuteurReferenceTp = null;
                    cellule.removeCls('vp-ref-erreur');
                }
            }, 2500);
        }
    },

    /* ------------------------------------------------------------------------------------------------------
     * Cas 1 du 03/11/2026 : colonne à cocher « C » (ligne au comptant) d'une vente assurance. La colonne n'est
     * créée que si le contrôleur l'appelle (KEY_LIGNE_COMPTANT_VO = 1) : sinon la grille est celle d'aujourd'hui.
     * ------------------------------------------------------------------------------------------------------ */

    /** La colonne « C » si elle est en place, sinon null. */
    colonneComptant: function () {
        const grille = this.down('#venteGrid');
        return grille ? grille.down('#colComptant') : null;
    },

    /** Crée la colonne (40 px, avant la colonne d'action) et règle sa visibilité ; idempotent. */
    construireColonneComptant: function (visible) {
        const me = this, grille = me.down('#venteGrid');
        if (!grille || !grille.rendered) {
            return;
        }
        let colonne = me.colonneComptant();
        if (!colonne) {
            const entete = grille.headerCt;
            const action = entete.items.findBy(function (c) {
                return c.isXType && c.isXType('actioncolumn');
            });
            const position = action ? entete.items.indexOf(action) : entete.items.getCount();
            colonne = entete.insert(position, {
                xtype: 'checkcolumn',
                text: 'C',
                itemId: 'colComptant',
                dataIndex: 'comptant',
                width: 40,
                align: 'center',
                sortable: false,
                menuDisabled: true,
                hideable: false,
                draggable: false,
                resizable: false,
                tdCls: 'vp-cpt-cellule',
                tooltip: 'Ligne au comptant : hors assurance, réglée par le client ; une vente comptant est créée à la clôture',
                hidden: !visible
            });
            grille.getView().refresh();
            return;
        }
        if (colonne.isHidden() === !!visible) {
            colonne.setVisible(!!visible);
        }
    },

    /** Retire la colonne (paramètre revenu à 0) ; rien si elle n'existe pas. */
    retirerColonneComptant: function () {
        const grille = this.down('#venteGrid'), colonne = this.colonneComptant();
        if (grille && colonne) {
            grille.headerCt.remove(colonne, true);
            grille.getView().refresh();
        }
    }
});
