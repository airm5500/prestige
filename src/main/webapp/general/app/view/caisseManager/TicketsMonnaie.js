/* global Ext */

/*
 * Ticket monnaie, lot 4 (analyse du 02/12/2026) : menu « Tickets monnaie » (SERVICE CLIENT, droit
 * P_TICKET_MONNAIE_CONSULTER). Le guichet saisit ou scanne le numero du ticket, voit son solde et ses mouvements, et
 * rembourse en especes (droit P_TICKET_MONNAIE_REMBOURSER), dans sa caisse ouverte.
 *  - Aucune fenetre : la confirmation se fait dans le bouton (premier clic « Confirmer ... ? », second clic
 *    remboursement), Echap l'annule.
 *  - Au-dela du plafond de remboursement (ou plafond a 0), un responsable approuve dans le volet : son badge (code PIN
 *    ensuite si KEY_CONNEXION_BADGE_PIN le demande), ou son code PIN seul, unique (retour du 03/12).
 *  - Chaque demande porte une reference (X-Client-Ref) : rejouee apres une reponse perdue, elle rend le resultat deja
 *    enregistre au lieu de rembourser deux fois.
 *  - Le justificatif (nouveau solde) s'imprime a la suite ; « Réimprimer » donne un DUPLICATA.
 * Lot 5 : onglet « Liste » (periode Du / Au par date de creation ou de mouvement, filtres sur les mouvements Tous,
 * Reglement vente, Hors reglement vente, etat, debut du numero ; totaux ; pagination) ; un clic sur une ligne ouvre le
 * ticket dans l'onglet « Ticket », qui reste l'onglet d'ouverture (guichet) ; « Réimprimer le ticket » (DUPLICATA).
 * Lot 5b : onglet « Inventaire » : encours des tickets en cours a une date, decomposition depuis l'inventaire precedent,
 * alertes (a verifier, pas des preuves), historique. « Valider l'inventaire » (droit P_TICKET_MONNAIE_INVENTAIRE) :
 * confirmation dans le bouton ; l'encours affiche est renvoye au serveur, qui refuse s'il a change. Un inventaire valide
 * est fige et se reimprime a l'identique. Une seule date (« au ») : un inventaire est un arrete, pas une periode.
 * Retour du 03/12 : onglet « Accords » (periode Du / Au) : chaque essai d'accord d'un responsable, accepte ou refuse,
 * avec l'operation, le ticket, le montant, l'operateur, le responsable, le moyen (badge, badge + PIN, code PIN),
 * le motif du refus et le poste.
 */
Ext.define('testextjs.view.caisseManager.TicketsMonnaie', {
    extend: 'Ext.tab.Panel',
    xtype: 'ticketsmonnaie',
    cls: 'tm-ecran',
    requires: ['testextjs.view.commun.ChampPeriode'],

    ETATS: {EN_COURS: 'En cours', SOLDE: 'Soldé', ANNULE: 'Annulé', BLOQUE: 'Bloqué'},
    TYPES: {CREATION: 'Création', UTILISATION: 'Utilisation', REMBOURSEMENT: 'Remboursement', CORRECTION: 'Correction',
        ANNULATION: 'Annulation'},

    initComponent: function () {
        var me = this, aujourdhui = new Date();
        me.liste = Ext.create('Ext.data.Store', {
            fields: ['id', 'numero', 'le', 'statut', 'initial', 'solde', 'client', 'vente', 'utilise', 'rembourse', 'corrige', 'montantFiltre'],
            pageSize: 20,
            proxy: {type: 'ajax', url: '../api/v1/tickets-monnaie/liste', timeout: 60000,
                reader: {type: 'json', root: 'data', totalProperty: 'total'}},
            listeners: {
                beforeload: function (st) {
                    st.getProxy().extraParams = me.filtres();
                },
                load: function (st, recs, ok) {
                    var o = st.getProxy().getReader().rawData || {}, t = o.totaux || {};
                    me.down('#tmTotaux').update(!ok || o.success === false ? '<span style="color:#b91c1c">' + me.e(o.msg || 'Liste indisponible (droit ou connexion).') + '</span>'
                            : '<span class="tm-totaux">' + t.nombre + ' ticket(s) — initial ' + me.f(t.initial) + ' — utilisé ' + me.f(t.utilise)
                            + ' — remboursé ' + me.f(t.rembourse) + (o.filtre !== 'TOUS' ? ' — total du filtre ' + me.f(t.montantFiltre) : '')
                            + ' — solde ' + me.f(t.solde) + '</span>');
                }
            }
        });
        me.inventaire = Ext.create('Ext.data.Store', {fields: ['numero', 'le', 'initial', 'solde', 'alertes'], data: []});
        me.inventaireAlertes = Ext.create('Ext.data.Store', {fields: ['type', 'libelle', 'sujet', 'detail'], data: []});
        me.inventaires = Ext.create('Ext.data.Store', {fields: ['id', 'jour', 'arrete', 'nombre', 'encours', 'controleur', 'valideLe'], data: []});
        me.accords = Ext.create('Ext.data.Store', {
            fields: ['id', 'le', 'operation', 'ticket', 'vente', 'montant', 'operateur', 'responsable', 'moyen', 'resultat', 'motif', 'poste'],
            proxy: {type: 'ajax', url: '../api/v1/tickets-monnaie/accords', timeout: 60000,
                reader: {type: 'json', root: 'data', totalProperty: 'total'}},
            listeners: {
                beforeload: function (st) {
                    var d = function (id) {
                        var v = me.down('#' + id).getValue();
                        return v ? Ext.Date.format(v, 'Y-m-d') : '';
                    };
                    st.getProxy().extraParams = {du: d('tmAccDu'), au: d('tmAccAu')};
                },
                load: function (st, recs, ok) {
                    var o = st.getProxy().getReader().rawData || {};
                    me.down('#tmAccResume').update(!ok || o.success === false ? '<span style="color:#b91c1c">' + me.e(o.msg || 'Liste indisponible (droit ou connexion).') + '</span>'
                            : '<span class="tm-acc-resume">' + o.total + ' essai(s) — ' + o.acceptes + ' accepté(s) — ' + o.refuses + ' refusé(s)</span>');
                }
            }
        });
        var montant = function (texte, champ, largeur) {
            return {text: texte, dataIndex: champ, width: largeur || 95, align: 'right', renderer: function (v) {
                    return me.f(v);
                }};
        };
        Ext.applyIf(me, {
            items: [{
                    title: 'Ticket', itemId: 'tmOngletTicket', bodyPadding: 12, autoScroll: true, items: [{
                    xtype: 'container', layout: 'hbox', margin: '0 0 10 0', items: [
                        {xtype: 'textfield', itemId: 'tmNumero', fieldLabel: 'N° du ticket', labelWidth: 85, width: 300,
                            emptyText: 'Saisir ou scanner (TM...)', enableKeyEvents: true, selectOnFocus: true,
                            listeners: {
                                specialkey: function (f, e) {
                                    if (e.getKey() === e.ENTER) {
                                        me.chercher();
                                    }
                                }
                            }},
                        {xtype: 'button', itemId: 'tmChercher', text: 'Rechercher', iconCls: 'searchicon', cls: 'ordo-btn-primaire',
                            margin: '0 0 0 8', handler: function () {
                                me.chercher();
                            }}
                    ]
                }, {
                    xtype: 'component', itemId: 'tmFiche', html: ''
                }, {
                    xtype: 'container', itemId: 'tmRembourser', hidden: true, margin: '10 0 0 0', items: [
                        {xtype: 'numberfield', itemId: 'tmMontant', fieldLabel: 'Montant à rembourser (espèces)', labelWidth: 200,
                            width: 330, allowDecimals: false, minValue: 1, hideTrigger: true, enableKeyEvents: true, selectOnFocus: true,
                            listeners: {
                                change: function () {
                                    me.majBouton();
                                },
                                specialkey: function (f, e) {
                                    me.touche(e);
                                }
                            }},
                        {xtype: 'container', itemId: 'tmApprobation', hidden: true, layout: 'hbox', margin: '4 0 4 0', items: [
                                {xtype: 'textfield', itemId: 'tmApprobBadge', inputType: 'password', fieldLabel: 'Responsable',
                                    labelWidth: 85, width: 300, emptyText: 'Badge, ou code PIN', inputAttrTpl: 'autocomplete="off"',
                                    listeners: {specialkey: function (f, e) {
                                            me.touche(e);
                                        }}},
                                {xtype: 'textfield', itemId: 'tmApprobPin', inputType: 'password', fieldLabel: 'Code PIN',
                                    labelWidth: 65, width: 140, margin: '0 0 0 8', maxLength: 4, enforceMaxLength: true,
                                    inputAttrTpl: 'autocomplete="off" inputmode="numeric"',
                                    listeners: {specialkey: function (f, e) {
                                            me.touche(e);
                                        }}}
                            ]},
                        {xtype: 'container', layout: 'hbox', margin: '6 0 0 0', items: [
                                {xtype: 'button', itemId: 'tmValider', text: 'Rembourser', cls: 'ordo-btn-primaire', scale: 'medium',
                                    handler: function () {
                                        me.valider();
                                    }},
                                {xtype: 'button', itemId: 'tmAnnuler', text: 'Annuler (Échap)', cls: 'ordo-btn', scale: 'medium',
                                    margin: '0 0 0 8', hidden: true, handler: function () {
                                        me.annulerConfirmation();
                                    }}
                            ]}
                    ]
                }, {
                    xtype: 'component', itemId: 'tmMessage', margin: '10 0 0 0', html: ''
                }, {
                    xtype: 'component', itemId: 'tmImpression', html: ''
                }, {
                    xtype: 'container', itemId: 'tmApres', hidden: true, layout: 'hbox', margin: '6 0 0 0', items: [
                        {xtype: 'button', itemId: 'tmReimprimer', text: 'Réimprimer le justificatif', iconCls: 'printable', cls: 'ordo-btn',
                            handler: function () {
                                me.imprimer(me.dernierMouvement);
                            }}
                    ]
                }, {
                    xtype: 'button', itemId: 'tmReimprimerTicket', text: 'Réimprimer le ticket monnaie', iconCls: 'printable', cls: 'ordo-btn',
                    hidden: true, margin: '10 0 0 0', handler: function () {
                        me.reimprimerTicket();
                    }
                }, {
                    /* lot 7 : correction, rattachement (D5) et blocage, par un responsable ; confirmation dans le bouton */
                    xtype: 'fieldset', itemId: 'tmGestion', title: 'Gestion du ticket (responsable)', hidden: true, margin: '14 0 0 0',
                    width: 680, defaults: {margin: '4 0 4 0'}, items: [
                        {xtype: 'textfield', itemId: 'tmGestMotif', fieldLabel: 'Motif (obligatoire)', labelWidth: 125, width: 640, maxLength: 250,
                            enforceMaxLength: true, listeners: {specialkey: function (f, e) {
                                    me.toucheGestion(e, null);
                                }}},
                        {xtype: 'container', itemId: 'tmCorrection', layout: 'hbox', items: [
                                {xtype: 'combobox', itemId: 'tmCorrSens', fieldLabel: 'Correction', labelWidth: 125, width: 250, editable: false,
                                    queryMode: 'local', forceSelection: true, store: [[1, 'Crédit (+)'], [-1, 'Débit (−)']], value: 1,
                                    listeners: {change: function () {
                                            me.annulerGestion();
                                        }}},
                                {xtype: 'numberfield', itemId: 'tmCorrMontant', fieldLabel: 'Montant', labelWidth: 55, width: 160, margin: '0 0 0 8',
                                    minValue: 1, allowDecimals: false, hideTrigger: true, enableKeyEvents: true, listeners: {
                                        change: function () {
                                            me.annulerGestion();
                                        },
                                        specialkey: function (f, e) {
                                            me.toucheGestion(e, 'correction');
                                        }}},
                                {xtype: 'button', itemId: 'tmCorrValider', text: 'Corriger', cls: 'ordo-btn-primaire', margin: '0 0 0 8',
                                    handler: function () {
                                        me.gerer('correction');
                                    }}
                            ]},
                        {xtype: 'combobox', itemId: 'tmCorrOrigine', fieldLabel: 'Mouvement corrigé', labelWidth: 125, width: 640, editable: false,
                            queryMode: 'local', valueField: 'id', displayField: 'libelle', emptyText: '(aucun : correction libre)',
                            store: Ext.create('Ext.data.Store', {fields: ['id', 'libelle']}), listeners: {change: function () {
                                    me.annulerGestion();
                                }}},
                        {xtype: 'container', itemId: 'tmRattachement', layout: 'hbox', items: [
                                {xtype: 'textfield', itemId: 'tmRattClient', fieldLabel: 'N° de fiche client', labelWidth: 125, width: 300,
                                    listeners: {
                                        change: function () {
                                            me.annulerGestion();
                                        },
                                        specialkey: function (f, e) {
                                            me.toucheGestion(e, 'rattachement');
                                        }}},
                                {xtype: 'button', itemId: 'tmRattValider', text: 'Rattacher au client', cls: 'ordo-btn-primaire', margin: '0 0 0 8',
                                    handler: function () {
                                        me.gerer('rattachement');
                                    }}
                            ]},
                        {xtype: 'container', layout: 'hbox', items: [
                                {xtype: 'button', itemId: 'tmBlocValider', text: 'Bloquer le ticket', cls: 'ordo-btn', handler: function () {
                                        me.gerer('blocage');
                                    }},
                                {xtype: 'button', itemId: 'tmGestAnnuler', text: 'Annuler (Échap)', cls: 'ordo-btn', margin: '0 0 0 8', hidden: true,
                                    handler: function () {
                                        me.annulerGestion();
                                    }}
                            ]}
                    ]
                }]
                }, {
                    title: 'Liste', itemId: 'tmOngletListe', layout: 'fit',
                    dockedItems: [{xtype: 'toolbar', dock: 'top', itemId: 'tmBarreListe', enableOverflow: true, items: [
                                {xtype: 'datefield', itemId: 'tmDu', fieldLabel: 'Du', labelWidth: 22, width: 135, format: 'd/m/Y', value: aujourdhui, maxValue: aujourdhui},
                                {xtype: 'datefield', itemId: 'tmAu', fieldLabel: 'au', labelWidth: 20, width: 133, format: 'd/m/Y', value: aujourdhui, maxValue: aujourdhui,
                                    plugins: [{ptype: 'champperiode', debut: 'tmDu', declencher: 'tmListeChercher', libelle: 'Période', largeur: 230}]},
                                {xtype: 'combobox', itemId: 'tmDateSur', fieldLabel: 'Date de', labelWidth: 50, width: 160, editable: false, queryMode: 'local',
                                    value: 'mouvement', store: [['mouvement', 'mouvement'], ['creation', 'création']]},
                                {xtype: 'container', itemId: 'tmFiltre', layout: 'hbox', defaults: {xtype: 'button', toggleGroup: 'tmFiltreGroupe' + me.getId(),
                                        allowDepress: false, cls: 'ordo-btn', listeners: {toggle: function (b, presse) {
                                                if (presse) {
                                                    /* l'ancien bouton n'est relache qu'apres : le filtre vient du bouton enfonce */
                                                    me.filtreCourant = b.filtre;
                                                    me.chargerListe();
                                                }
                                            }}}, items: [
                                        {text: 'Tous', itemId: 'tmFTous', pressed: true, filtre: 'TOUS'},
                                        {text: 'Règlement vente', itemId: 'tmFReglement', filtre: 'REGLEMENT'},
                                        {text: 'Hors règlement vente', itemId: 'tmFHors', filtre: 'HORS_REGLEMENT'}]},
                                {xtype: 'combobox', itemId: 'tmStatut', fieldLabel: 'État', labelWidth: 30, width: 130, editable: false, queryMode: 'local',
                                    value: 'TOUS', store: [['TOUS', 'Tous'], ['EN_COURS', 'En cours'], ['SOLDE', 'Soldé'], ['ANNULE', 'Annulé'], ['BLOQUE', 'Bloqué']]},
                                {xtype: 'textfield', itemId: 'tmRecherche', emptyText: 'N° (début)', width: 110, enableKeyEvents: true,
                                    listeners: {specialkey: function (f, e) {
                                            if (e.getKey() === e.ENTER) {
                                                me.chargerListe();
                                            }
                                        }}},
                                {xtype: 'button', itemId: 'tmListeChercher', text: 'Rechercher', iconCls: 'searchicon', cls: 'ordo-btn-primaire', handler: function () {
                                        me.chargerListe();
                                    }}
                            ]}, {xtype: 'pagingtoolbar', dock: 'bottom', store: me.liste, displayInfo: true, items: ['-', {xtype: 'component', itemId: 'tmTotaux', html: ''}]}],
                    items: [{xtype: 'gridpanel', itemId: 'tmGrille', store: me.liste, columns: [
                                {text: 'N°', dataIndex: 'numero', width: 120},
                                {text: 'Créé le', dataIndex: 'le', width: 120},
                                {text: 'État', dataIndex: 'statut', width: 80, renderer: function (v) {
                                        return me.ETATS[v] || v;
                                    }},
                                {text: 'Client (fiche)', dataIndex: 'client', width: 100},
                                {text: 'Vente', dataIndex: 'vente', width: 110},
                                montant('Initial', 'initial'), montant('Utilisé', 'utilise'), montant('Remboursé', 'rembourse'),
                                montant('Filtre', 'montantFiltre'), montant('Solde', 'solde')],
                            listeners: {itemclick: function (g, rec) {
                                    me.ouvrirTicket(rec.get('numero'));
                                }}}]
                }, {
                    title: 'Inventaire', itemId: 'tmOngletInventaire', layout: 'border',
                    dockedItems: [{xtype: 'toolbar', dock: 'top', itemId: 'tmBarreInventaire', items: [
                                {xtype: 'datefield', itemId: 'tmInvDate', fieldLabel: 'Inventaire au', labelWidth: 80, width: 190, format: 'd/m/Y',
                                    value: aujourdhui, maxValue: aujourdhui, listeners: {
                                        select: function () {
                                            me.calculerInventaire();
                                        },
                                        specialkey: function (f, e) {
                                            if (e.getKey() === e.ENTER) {
                                                me.calculerInventaire();
                                            }
                                        }}},
                                {xtype: 'button', itemId: 'tmInvCalculer', text: 'Calculer', iconCls: 'searchicon', cls: 'ordo-btn-primaire', handler: function () {
                                        me.calculerInventaire();
                                    }},
                                '-',
                                {xtype: 'button', itemId: 'tmInvValider', text: "Valider l'inventaire", cls: 'ordo-btn-primaire', hidden: true, handler: function () {
                                        me.validerInventaire();
                                    }},
                                {xtype: 'button', itemId: 'tmInvAnnuler', text: 'Annuler (Échap)', cls: 'ordo-btn', hidden: true, handler: function () {
                                        me.annulerInventaire();
                                    }},
                                {xtype: 'button', itemId: 'tmInvImprimer', text: "Imprimer l'inventaire", iconCls: 'printable', cls: 'ordo-btn', hidden: true, handler: function () {
                                        me.imprimerInventaire();
                                    }}
                            ]}],
                    items: [{region: 'north', xtype: 'container', padding: '6 10 4 10', items: [
                                {xtype: 'component', itemId: 'tmInvResume', html: ''},
                                {xtype: 'component', itemId: 'tmInvMessage', html: ''}]},
                        {region: 'center', xtype: 'gridpanel', itemId: 'tmInvGrille', store: me.inventaire, columns: [
                                {text: 'N°', dataIndex: 'numero', width: 120},
                                {text: 'Créé le', dataIndex: 'le', width: 120},
                                montant('Initial', 'initial'), montant('Solde', 'solde'),
                                {text: 'Alertes', dataIndex: 'alertes', flex: 1, renderer: function (v) {
                                        return v ? '<span style="color:#b45309">' + me.e(v) + '</span>' : '';
                                    }}]},
                        {region: 'east', width: 420, split: true, layout: {type: 'vbox', align: 'stretch'}, items: [
                                {xtype: 'gridpanel', itemId: 'tmInvAlertes', title: 'Alertes (à vérifier, ce ne sont pas des preuves)', flex: 1,
                                    store: me.inventaireAlertes, columns: [
                                        {text: 'Alerte', dataIndex: 'libelle', width: 150},
                                        {text: 'Ticket ou caissier', dataIndex: 'sujet', width: 110},
                                        {text: 'Détail', dataIndex: 'detail', flex: 1}]},
                                {xtype: 'gridpanel', itemId: 'tmInvHistorique', title: 'Inventaires validés', flex: 1, store: me.inventaires, columns: [
                                        {text: 'Au', dataIndex: 'jour', width: 85, renderer: function (v) {
                                                return v ? v.split('-').reverse().join('/') : '';
                                            }},
                                        {text: 'Tickets', dataIndex: 'nombre', width: 60, align: 'right'},
                                        montant('Encours', 'encours'),
                                        {text: 'Contrôleur', dataIndex: 'controleur', flex: 1}],
                                    listeners: {itemclick: function (g, rec) {
                                            me.ouvrirInventaire(rec.get('id'));
                                        }}}]}]
                }, {
                    title: 'Accords', itemId: 'tmOngletAccords', layout: 'fit',
                    dockedItems: [{xtype: 'toolbar', dock: 'top', itemId: 'tmBarreAccords', items: [
                                {xtype: 'datefield', itemId: 'tmAccDu', fieldLabel: 'Du', labelWidth: 22, width: 135, format: 'd/m/Y', value: aujourdhui, maxValue: aujourdhui},
                                {xtype: 'datefield', itemId: 'tmAccAu', fieldLabel: 'au', labelWidth: 20, width: 133, format: 'd/m/Y', value: aujourdhui, maxValue: aujourdhui,
                                    plugins: [{ptype: 'champperiode', debut: 'tmAccDu', declencher: 'tmAccChercher', libelle: 'Période', largeur: 230}]},
                                {xtype: 'button', itemId: 'tmAccChercher', text: 'Rechercher', iconCls: 'searchicon', cls: 'ordo-btn-primaire', handler: function () {
                                        me.accords.load();
                                    }},
                                '-', {xtype: 'component', itemId: 'tmAccResume', html: ''}
                            ]}],
                    items: [{xtype: 'gridpanel', itemId: 'tmAccGrille', store: me.accords, columns: [
                                {text: 'Le', dataIndex: 'le', width: 130},
                                {text: 'Opération', dataIndex: 'operation', width: 105},
                                {text: 'Ticket', dataIndex: 'ticket', width: 115},
                                montant('Montant', 'montant', 80),
                                {text: 'Opérateur', dataIndex: 'operateur', width: 130},
                                {text: 'Responsable', dataIndex: 'responsable', width: 130},
                                {text: 'Moyen', dataIndex: 'moyen', width: 115},
                                {text: 'Résultat', dataIndex: 'resultat', width: 75, renderer: function (v) {
                                        return '<span style="font-weight:bold;color:' + (v === 'Refusé' ? '#b91c1c' : '#15803d') + '">' + me.e(v) + '</span>';
                                    }},
                                {text: 'Motif du refus', dataIndex: 'motif', width: 150},
                                {text: 'Poste', dataIndex: 'poste', flex: 1, minWidth: 90}]}]
                }]
        });
        me.callParent(arguments);
        me.on('tabchange', function (tp, onglet) {
            if (onglet.itemId === 'tmOngletListe' && !me.listeChargee) {
                me.listeChargee = true;
                me.chargerListe();
            }
            if (onglet.itemId === 'tmOngletAccords' && !me.accordsCharges) {
                me.accordsCharges = true;
                me.accords.load();
            }
            if (onglet.itemId === 'tmOngletInventaire' && !me.inventaireCharge) {
                me.inventaireCharge = true;
                me.calculerInventaire();
            }
        });
        me.on('afterrender', function () {
            Ext.defer(function () {
                me.down('#tmNumero').focus(true);
            }, 200);
        });
    },

    filtres: function () {
        var me = this, d = function (id) {
            var v = me.down('#' + id).getValue();
            return v ? Ext.Date.format(v, 'Y-m-d') : '';
        };
        return {du: d('tmDu'), au: d('tmAu'), dateSur: me.down('#tmDateSur').getValue(), filtre: me.filtreCourant || 'TOUS',
            statut: me.down('#tmStatut').getValue(), recherche: me.down('#tmRecherche').getValue() || ''};
    },

    chargerListe: function () {
        this.liste.loadPage(1);
    },

    ouvrirTicket: function (numero) {
        var me = this;
        me.setActiveTab(me.down('#tmOngletTicket'));
        me.down('#tmNumero').setValue(numero);
        me.chercher();
    },

    reimprimerTicket: function () {
        var me = this;
        if (!me.ticket) {
            return;
        }
        Ext.Ajax.request({
            method: 'POST', url: '../api/v1/tickets-monnaie/' + encodeURIComponent(me.ticket.numero) + '/reimpression', timeout: 60000,
            success: function (r) {
                var o = Ext.JSON.decode(r.responseText, true) || {};
                me.down('#tmImpression').update(o.success ? '<div class="tm-impression" style="color:#15803d">Ticket réimprimé (DUPLICATA).</div>'
                        : '<div class="tm-impression" style="color:#b45309">' + me.e(o.msg || "Le ticket n'a pas pu être imprimé.") + '</div>');
            }
        });
    },

    e: function (t) {
        return Ext.String.htmlEncode(t === undefined || t === null ? '' : String(t));
    },

    f: function (n) {
        /* separateur des milliers : espace, quelle que soit la langue d'Ext (« 3.050 » sinon) */
        return String(Math.round(Number(n) || 0)).replace(/\B(?=(\d{3})+(?!\d))/g, ' ') + ' F';
    },

    message: function (texte, ok) {
        this.down('#tmMessage').update(texte ? '<div class="tm-message" style="font-weight:bold;color:' + (ok ? '#15803d' : '#b91c1c')
                + '">' + this.e(texte) + '</div>' : '');
    },

    chercher: function () {
        var me = this, numero = Ext.String.trim(me.down('#tmNumero').getValue() || '').toUpperCase();
        me.annulerConfirmation();
        me.down('#tmApres').hide();
        me.message('');
        me.down('#tmImpression').update('');
        if (!numero) {
            me.message('Saisissez ou scannez le numéro du ticket.');
            return;
        }
        Ext.Ajax.request({
            method: 'GET', url: '../api/v1/tickets-monnaie/' + encodeURIComponent(numero),
            success: function (r) {
                var o = Ext.JSON.decode(r.responseText, true) || {};
                if (!o.success) {
                    me.ticket = null;
                    me.afficher(null);
                    me.message(o.msg || 'Ticket introuvable.');
                    return;
                }
                me.ticket = o.data;
                me.peutRembourser = o.peutRembourser;
                me.peutCorriger = o.peutCorriger;
                me.peutRattacher = o.peutRattacher;
                me.afficher(o.data);
            },
            failure: function (r) {
                var o = Ext.JSON.decode(r.responseText, true) || {};
                me.message(o.msg || 'Recherche impossible (connexion).');
            }
        });
    },

    afficher: function (t) {
        var me = this, fiche = me.down('#tmFiche'), volet = me.down('#tmRembourser');
        me.down('#tmReimprimerTicket').setVisible(!!(t && t.vente));
        me.afficherGestion(t);
        if (!t) {
            fiche.update('');
            volet.hide();
            return;
        }
        var lignes = (t.mouvements || []).map(function (m) {
            return '<tr><td>' + me.e(m.le) + '</td><td>' + me.e(me.TYPES[m.type] || m.type) + '</td><td class="tm-num">'
                    + (m.soldeApres < m.soldeAvant ? '-' : '+') + me.f(m.montant) + '</td><td class="tm-num">' + me.f(m.soldeApres)
                    + '</td><td>' + me.e(m.par) + '</td><td class="tm-motif">' + me.e(m.motif) + '</td></tr>';
        }).join('');
        var historique = (t.historique || []).map(function (h) {
            return '<tr><td>' + me.e(h.le) + '</td><td>' + me.e(h.action) + '</td><td>' + me.e(h.detail) + '</td><td>' + me.e(h.par)
                    + '</td><td>' + me.e(h.motif) + '</td></tr>';
        }).join('');
        fiche.update('<div class="tm-fiche" style="font-size:13px;line-height:1.6">'
                + '<div><b>Ticket ' + me.e(t.numero) + '</b> — ' + me.e(me.ETATS[t.statut] || t.statut)
                + (t.vente ? ' — vente ' + me.e(t.vente) : '') + ' — créé le ' + me.e(t.le) + '</div>'
                + '<div class="tm-client">Client : ' + (t.client ? 'fiche n° ' + me.e(t.client) : 'anonyme') + '</div>'
                + '<div>Montant initial : <b class="tm-initial">' + me.f(t.initial) + '</b> &nbsp; Solde : <b class="tm-solde">'
                + me.f(t.solde) + '</b></div>'
                + '<table class="tm-mouvements" style="border-collapse:collapse;margin-top:6px"><tr><th align="left">Le</th>'
                + '<th align="left">Mouvement</th><th align="right">Montant</th><th align="right">Solde</th><th align="left">Par</th>'
                + '<th align="left">Motif</th></tr>' + lignes + '</table>'
                + (historique ? '<table class="tm-historique" style="border-collapse:collapse;margin-top:6px"><tr><th align="left">Le</th>'
                        + '<th align="left">Action</th><th align="left">Détail</th><th align="left">Par</th><th align="left">Motif</th></tr>'
                        + historique + '</table>' : '')
                + '</div>');
        var remboursable = t.statut === 'EN_COURS' && t.solde > 0 && me.peutRembourser;
        volet.setVisible(remboursable);
        if (!remboursable) {
            if (t.statut === 'EN_COURS' && !me.peutRembourser) {
                me.message('Droit manquant : Ticket monnaie : rembourser.');
            }
            return;
        }
        me.down('#tmApprobBadge').setValue('');
        me.down('#tmApprobPin').setValue('');
        me.down('#tmMontant').setValue(t.solde);
        me.majBouton();
        Ext.defer(function () {
            me.down('#tmMontant').focus(true);
        }, 50);
    },

    montant: function () {
        var v = this.down('#tmMontant').getValue();
        return v === null || v === undefined || v === '' ? null : Number(v);
    },

    approbationRequise: function (m) {
        var p = this.ticket ? this.ticket.plafondRemboursement : 0;
        return !p || p <= 0 || m > p;
    },

    majBouton: function () {
        var me = this, m = me.montant();
        if (!me.ticket) {
            return;
        }
        me.confirmation = false;
        me.cle = null;
        me.down('#tmAnnuler').hide();
        me.down('#tmApprobation').setVisible(m > 0 && me.approbationRequise(m));
        me.down('#tmValider').setText(m > 0 ? 'Rembourser ' + me.f(m) : 'Rembourser');
    },

    touche: function (e) {
        if (e.getKey() === e.ENTER) {
            this.valider();
        } else if (e.getKey() === e.ESC) {
            this.annulerConfirmation();
        }
    },

    annulerConfirmation: function () {
        var me = this;
        me.confirmation = false;
        me.cle = null;
        if (me.down('#tmAnnuler')) {
            me.down('#tmAnnuler').hide();
            var m = me.montant();
            me.down('#tmValider').setText(m > 0 ? 'Rembourser ' + me.f(m) : 'Rembourser');
        }
    },

    /* premier clic : la question dans le bouton ; second clic : le remboursement */
    valider: function () {
        var me = this, m = me.montant(), t = me.ticket;
        if (!t || me.enCours) {
            return;
        }
        if (!(m > 0) || Math.floor(m) !== m) {
            me.message('Le montant doit être un entier strictement positif.');
            return;
        }
        if (m > t.solde) {
            me.message('Le montant dépasse le solde du ticket (' + me.f(t.solde) + ').');
            return;
        }
        if (me.approbationRequise(m) && !me.down('#tmApprobBadge').getValue() && !me.down('#tmApprobPin').getValue()) {
            me.down('#tmApprobation').show();
            me.message('Au-delà du plafond : un responsable scanne son badge, ou tape son code PIN.');
            me.down('#tmApprobBadge').focus(true, 80);
            return;
        }
        if (!me.confirmation) {
            me.confirmation = true;
            me.cle = 'tm-' + Date.now().toString(36) + '-' + Math.random().toString(36).slice(2, 10);
            me.down('#tmValider').setText('Confirmer le remboursement de ' + me.f(m) + ' ?');
            me.down('#tmAnnuler').show();
            me.message('');
            return;
        }
        me.envoyer(m, me.cle, 0);
    },

    envoyer: function (m, cle, essai) {
        var me = this, t = me.ticket;
        me.enCours = true;
        me.down('#tmValider').disable();
        Ext.Ajax.request({
            method: 'POST', url: '../api/v1/tickets-monnaie/' + encodeURIComponent(t.numero) + '/remboursements',
            headers: {'X-Client-Ref': cle}, timeout: 60000,
            jsonData: {montant: m, approbateurBadge: me.down('#tmApprobBadge').getValue() || null,
                approbateurPin: me.down('#tmApprobPin').getValue() || null},
            success: function (r) {
                me.reponse(Ext.JSON.decode(r.responseText, true) || {});
            },
            failure: function (r) {
                var o = Ext.JSON.decode(r.responseText, true);
                if (o && o.msg) {
                    me.reponse(o);
                    return;
                }
                /* reponse perdue : la meme reference ne rembourse jamais deux fois ; on retrouve le resultat */
                Ext.Ajax.request({
                    method: 'GET', url: '../api/v1/tickets-monnaie/remboursements/cle/' + encodeURIComponent(cle),
                    success: function (r2) {
                        var o2 = Ext.JSON.decode(r2.responseText, true) || {};
                        if (o2.success) {
                            me.reponse(o2);
                        } else if (essai < 1) {
                            me.envoyer(m, cle, essai + 1);
                        } else {
                            me.fin();
                            me.message('Connexion perdue : le remboursement n\'est pas enregistré. Réessayez.');
                        }
                    },
                    failure: function () {
                        me.fin();
                        me.message('Connexion perdue : vérifiez le solde du ticket avant de réessayer.');
                    }
                });
            }
        });
    },

    fin: function () {
        this.enCours = false;
        this.down('#tmValider').enable();
    },

    /* lot 7 : volet de gestion selon les droits et l'etat du ticket */
    afficherGestion: function (t) {
        var me = this, g = me.down('#tmGestion'), corriger = !!(t && me.peutCorriger && t.statut !== 'ANNULE'),
                rattacher = !!(t && me.peutRattacher && t.statut !== 'ANNULE' && !t.client);
        me.annulerGestion();
        g.setVisible(corriger || rattacher);
        if (!t) {
            return;
        }
        me.down('#tmGestMotif').setValue('');
        me.down('#tmCorrMontant').setValue(null);
        me.down('#tmCorrSens').setValue(1);
        me.down('#tmRattClient').setValue('');
        me.down('#tmCorrection').setVisible(corriger);
        me.down('#tmCorrOrigine').setVisible(corriger);
        me.down('#tmBlocValider').setVisible(corriger);
        me.down('#tmRattachement').setVisible(rattacher);
        var st = me.down('#tmCorrOrigine').getStore();
        st.loadData((t.mouvements || []).map(function (m) {
            return {id: m.id, libelle: m.le + ' — ' + (me.TYPES[m.type] || m.type) + ' ' + (m.soldeApres < m.soldeAvant ? '-' : '+') + me.f(m.montant)};
        }));
        me.down('#tmCorrOrigine').setValue(null);
        me.annulerGestion();
    },

    texteGestion: function () {
        var t = this.ticket;
        return {correction: 'Corriger', rattachement: 'Rattacher au client',
            blocage: t && t.statut === 'BLOQUE' ? 'Débloquer le ticket' : 'Bloquer le ticket'};
    },

    boutonGestion: function (action) {
        return this.down({correction: '#tmCorrValider', rattachement: '#tmRattValider', blocage: '#tmBlocValider'}[action]);
    },

    annulerGestion: function () {
        var me = this, textes = me.texteGestion();
        me.gestConfirm = null;
        me.gestCle = null;
        if (!me.down('#tmGestAnnuler')) {
            return;
        }
        me.down('#tmGestAnnuler').hide();
        ['correction', 'rattachement', 'blocage'].forEach(function (a) {
            me.boutonGestion(a).setText(textes[a]);
        });
    },

    toucheGestion: function (e, action) {
        if (e.getKey() === e.ENTER && action) {
            this.gerer(action);
        } else if (e.getKey() === e.ESC) {
            this.annulerGestion();
        }
    },

    /* premier clic : la question dans le bouton ; second clic : l'envoi */
    gerer: function (action) {
        var me = this, t = me.ticket, motif = Ext.String.trim(me.down('#tmGestMotif').getValue() || ''), corps, question;
        if (!t || me.enCours) {
            return;
        }
        if (action === 'correction') {
            var sens = Number(me.down('#tmCorrSens').getValue()) < 0 ? -1 : 1, m = me.down('#tmCorrMontant').getValue();
            m = m === null || m === undefined || m === '' ? null : Number(m);
            if (!(m > 0) || Math.floor(m) !== m) {
                me.message('Le montant doit être un entier strictement positif.');
                return;
            }
            if (sens < 0 && m > t.solde) {
                me.message('Le débit dépasse le solde du ticket (' + me.f(t.solde) + ').');
                return;
            }
            if (sens > 0 && t.solde + m > t.initial) {
                me.message('Le solde ne peut pas dépasser le montant initial du ticket (' + me.f(t.initial) + ').');
                return;
            }
            corps = {sens: sens, montant: m, motif: motif, mouvementOrigineId: me.down('#tmCorrOrigine').getValue() || null};
            question = 'Confirmer la correction de ' + (sens > 0 ? '+' : '-') + me.f(m) + ' ?';
        } else if (action === 'rattachement') {
            var code = Ext.String.trim(me.down('#tmRattClient').getValue() || '');
            if (!code) {
                me.message('Saisissez le numéro de fiche du client.');
                return;
            }
            corps = {client: code, motif: motif};
            question = 'Confirmer le rattachement à la fiche ' + code + ' ?';
        } else {
            corps = {bloquer: t.statut !== 'BLOQUE', motif: motif};
            question = corps.bloquer ? 'Confirmer le blocage du ticket ?' : 'Confirmer le déblocage du ticket ?';
        }
        if (!motif) {
            me.message('Le motif est obligatoire.');
            me.down('#tmGestMotif').focus(true, 50);
            return;
        }
        if (me.gestConfirm !== action) {
            me.annulerGestion();
            me.gestConfirm = action;
            me.gestCle = 'tmg-' + Date.now().toString(36) + '-' + Math.random().toString(36).slice(2, 10);
            me.boutonGestion(action).setText(question);
            me.down('#tmGestAnnuler').show();
            me.message('');
            return;
        }
        me.envoyerGestion(action, corps, me.gestCle);
    },

    envoyerGestion: function (action, corps, cle) {
        var me = this, numero = me.ticket.numero, bouton = me.boutonGestion(action);
        me.enCours = true;
        bouton.disable();
        Ext.Ajax.request({
            method: 'POST', url: '../api/v1/tickets-monnaie/' + encodeURIComponent(numero) + '/'
                    + {correction: 'corrections', rattachement: 'rattachement', blocage: 'blocage'}[action],
            headers: {'X-Client-Ref': cle}, timeout: 60000, jsonData: corps,
            callback: function (opt, succes, r) {
                var o = Ext.JSON.decode(r.responseText, true) || {};
                me.enCours = false;
                bouton.enable();
                me.annulerGestion();
                if (!o.success) {
                    me.message(o.msg || (succes ? 'Opération refusée.' : 'Connexion perdue : vérifiez le ticket avant de réessayer.'));
                    return;
                }
                me.chercherApres(numero, o.msg, true);
            }
        });
    },

    reponse: function (o) {
        var me = this;
        me.fin();
        if (!o.success) {
            if (o.approbationRequise) {
                me.down('#tmApprobation').show();
                me.down('#tmApprobPin').setValue('');
                if (o.pinRequis) {
                    /* badge reconnu, code PIN a taper : la demande reste confirmee, Entree dans le code l'envoie */
                    me.message(o.msg);
                    me.down('#tmApprobPin').focus(true, 80);
                    return;
                }
                me.down('#tmApprobBadge').setValue('');
            }
            me.annulerConfirmation();
            me.message(o.msg || 'Remboursement refusé.');
            return;
        }
        me.dernierMouvement = o.mouvementId;
        var numero = me.ticket.numero;
        me.down('#tmNumero').setValue(numero);
        me.chercherApres(numero, 'Remboursé ' + me.f(o.montant) + ' en espèces. Nouveau solde : ' + me.f(o.soldeApres) + '.');
        if (!o.rejoue) {
            me.imprimer(o.mouvementId);
        }
    },

    /* relit le ticket (solde et mouvements a jour) et garde le message du remboursement */
    chercherApres: function (numero, texte, sansJustificatif) {
        var me = this;
        Ext.Ajax.request({
            method: 'GET', url: '../api/v1/tickets-monnaie/' + encodeURIComponent(numero),
            success: function (r) {
                var o = Ext.JSON.decode(r.responseText, true) || {};
                if (o.success) {
                    me.ticket = o.data;
                    me.afficher(o.data);
                }
                me.message(texte, true);
                me.down('#tmApres').setVisible(!sansJustificatif);
            }
        });
    },

    /* ---------------- lot 5b : inventaire ---------------- */

    messageInventaire: function (texte, couleur) {
        this.down('#tmInvMessage').update(texte ? '<div class="tm-inv-message" style="font-weight:bold;color:' + (couleur || '#b91c1c')
                + '">' + this.e(texte) + '</div>' : '');
    },

    calculerInventaire: function () {
        var me = this, d = me.down('#tmInvDate').getValue();
        me.annulerInventaire();
        me.messageInventaire('');
        if (!d) {
            me.messageInventaire('Choisissez la date de l\'inventaire.');
            return;
        }
        Ext.Ajax.request({
            method: 'GET', url: '../api/v1/tickets-monnaie/inventaire', params: {jour: Ext.Date.format(d, 'Y-m-d')}, timeout: 60000,
            success: function (r) {
                me.afficherInventaire(Ext.JSON.decode(r.responseText, true) || {});
            },
            failure: function (r) {
                var o = Ext.JSON.decode(r.responseText, true) || {};
                me.messageInventaire(o.msg || 'Inventaire indisponible (connexion).');
            }
        });
        me.chargerInventaires();
    },

    chargerInventaires: function () {
        var me = this;
        Ext.Ajax.request({
            method: 'GET', url: '../api/v1/tickets-monnaie/inventaires', timeout: 60000,
            success: function (r) {
                var o = Ext.JSON.decode(r.responseText, true) || {};
                me.inventaires.loadData(o.data || []);
            }
        });
    },

    ouvrirInventaire: function (id) {
        var me = this;
        me.annulerInventaire();
        Ext.Ajax.request({
            method: 'GET', url: '../api/v1/tickets-monnaie/inventaires/' + encodeURIComponent(id), timeout: 60000,
            success: function (r) {
                var o = Ext.JSON.decode(r.responseText, true) || {};
                if (o.success) {
                    me.down('#tmInvDate').setValue(Ext.Date.parse(o.jour, 'Y-m-d'));
                }
                me.afficherInventaire(o);
            }
        });
    },

    afficherInventaire: function (o) {
        var me = this, jour = o.jour ? o.jour.split('-').reverse().join('/') : '';
        me.inv = o.success ? o : null;
        me.inventaire.loadData(o.success ? o.lignes || [] : []);
        me.inventaireAlertes.loadData(o.success ? o.alertes || [] : []);
        me.down('#tmInvImprimer').setVisible(!!(o.success && o.valide));
        me.down('#tmInvValider').setVisible(!!(o.success && !o.valide && o.validable && o.peutValider));
        if (!o.success) {
            me.down('#tmInvResume').update('');
            me.messageInventaire(o.msg || 'Inventaire indisponible.');
            return;
        }
        var signe = function (v) {
            return (v < 0 ? '- ' : '+ ') + me.f(Math.abs(v));
        };
        me.down('#tmInvResume').update('<div class="tm-inv-resume" style="font-size:13px;line-height:1.6">'
                + '<div><b>Inventaire au ' + me.e(jour) + '</b> — arrêté à ' + me.e(o.arrete) + ' — '
                + (o.valide ? '<b style="color:#15803d">validé le ' + me.e(o.valideLe) + ' par ' + me.e(o.controleur) + '</b>'
                        : '<span style="color:#b45309">non validé</span>') + '</div>'
                + '<div>' + (o.precedent ? 'Inventaire précédent (' + me.e(o.precedent.jour.split('-').reverse().join('/')) + ') : ' : 'Aucun inventaire précédent : ')
                + me.f(o.encoursPrecedent) + ' &nbsp; créés ' + signe(o.creations) + ' &nbsp; utilisés ' + signe(-o.utilisations)
                + ' &nbsp; remboursés ' + signe(-o.remboursements) + ' &nbsp; corrections ' + signe(o.corrections)
                + ' &nbsp; annulations ' + signe(-o.annulations) + '</div>'
                + '<div>Encours : <b class="tm-inv-encours">' + me.f(o.encours) + '</b> — ' + o.nombre + ' ticket(s) en cours — '
                + (o.alertes || []).length + ' alerte(s)</div></div>');
        if (!o.valide && !o.validable && o.motif) {
            me.messageInventaire(o.motif, '#6b7280');
        } else if (!o.valide && o.validable && !o.peutValider) {
            me.messageInventaire('Validation réservée au contrôleur (droit « Ticket monnaie : valider l\'inventaire »).', '#6b7280');
        }
        me.annulerInventaire();
    },

    annulerInventaire: function () {
        var me = this, b = me.down('#tmInvValider');
        me.confirmationInv = false;
        me.cleInv = null;
        if (b) {
            b.setText(me.inv && !me.inv.valide ? "Valider l'inventaire (" + me.f(me.inv.encours) + ')' : "Valider l'inventaire");
            me.down('#tmInvAnnuler').hide();
        }
    },

    /* premier clic : la question dans le bouton ; second clic : la validation */
    validerInventaire: function () {
        var me = this, o = me.inv;
        if (!o || o.valide || me.enCoursInv) {
            return;
        }
        if (!me.confirmationInv) {
            me.confirmationInv = true;
            me.cleInv = 'inv-' + Date.now().toString(36) + '-' + Math.random().toString(36).slice(2, 10);
            me.down('#tmInvValider').setText("Confirmer l'inventaire de " + me.f(o.encours) + ' (' + o.nombre + ' ticket(s)) ?');
            me.down('#tmInvAnnuler').show();
            me.messageInventaire('');
            return;
        }
        me.enCoursInv = true;
        me.down('#tmInvValider').disable();
        Ext.Ajax.request({
            method: 'POST', url: '../api/v1/tickets-monnaie/inventaires', headers: {'X-Client-Ref': me.cleInv}, timeout: 60000,
            jsonData: {jour: o.jour, encours: o.encours},
            callback: function (opt, ok, r) {
                var rep = Ext.JSON.decode(r.responseText, true) || {};
                me.enCoursInv = false;
                me.down('#tmInvValider').enable();
                if (!rep.success) {
                    me.annulerInventaire();
                    me.messageInventaire(rep.msg || "L'inventaire n'a pas été validé (connexion) : recalculez.");
                    return;
                }
                me.afficherInventaire(rep);
                me.messageInventaire('Inventaire validé : ' + me.f(rep.encours) + ', ' + rep.nombre + ' ticket(s).', '#15803d');
                me.chargerInventaires();
            }
        });
    },

    imprimerInventaire: function () {
        var me = this;
        if (!me.inv || !me.inv.valide) {
            return;
        }
        Ext.Ajax.request({
            method: 'POST', url: '../api/v1/tickets-monnaie/inventaires/' + encodeURIComponent(me.inv.id) + '/impression', timeout: 60000,
            success: function (r) {
                var o = Ext.JSON.decode(r.responseText, true) || {};
                me.messageInventaire(o.success ? 'Inventaire imprimé.' : o.msg || "L'inventaire n'a pas pu être imprimé.", o.success ? '#15803d' : '#b45309');
            }
        });
    },

    imprimer: function (mouvementId) {
        var me = this;
        if (!mouvementId) {
            return;
        }
        Ext.Ajax.request({
            method: 'POST', url: '../api/v1/tickets-monnaie/remboursements/' + encodeURIComponent(mouvementId) + '/impression',
            timeout: 60000,
            success: function (r) {
                var o = Ext.JSON.decode(r.responseText, true) || {};
                me.down('#tmApres').show();
                me.down('#tmImpression').update(o.success ? '' : '<div class="tm-impression" style="color:#b45309">'
                        + me.e(o.msg || "Le justificatif n'a pas pu être imprimé.") + '</div>');
            }
        });
    }
});
