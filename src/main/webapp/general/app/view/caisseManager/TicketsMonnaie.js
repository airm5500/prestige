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
 * Plan du 04/12 :
 *  1. « Liste », « Inventaire » et « Accords » se rechargent a chaque ouverture, avec les filtres en place (avant :
 *     charges une seule fois) ; « Ticket » relit le ticket affiche.
 *  2. Code de controle : rembourser exige le numero et le code a 4 chiffres imprime sur le ticket du client, tapes
 *     (champ masque) ou scannes (le code-barres porte le numero suivi du code : il est separe ici, le code n'est jamais
 *     affiche). Le DUPLICATA demande l'accord d'un responsable et donne un nouveau code. Ticket d'avant la mise en
 *     service : comme avant, sans code.
 *  3. Impression A4 et export CSV / Excel des trois onglets ; client par son nom et ses prenoms ; colonnes sur toute
 *     la largeur ; ligne soldee en gras et en vert ; onglet « Ticket » en deux parties (le ticket et ses mouvements a
 *     gauche, le remboursement, la reimpression et la gestion a droite). « Inventaire » et « Accords » ne se voient
 *     qu'avec leur droit (les caissieres : « Ticket » et « Liste »).
 *  5. Mouvements du ticket dans une grille paginee et triable, de hauteur fixe.
 */
Ext.define('testextjs.view.caisseManager.TicketsMonnaie', {
    extend: 'Ext.tab.Panel',
    xtype: 'ticketsmonnaie',
    cls: 'tm-ecran',
    requires: ['testextjs.view.commun.ChampPeriode'],

    ETATS: {EN_COURS: 'En cours', SOLDE: 'Soldé', ANNULE: 'Annulé', BLOQUE: 'Bloqué'},
    TYPES: {CREATION: 'Création', UTILISATION: 'Utilisation', REMBOURSEMENT: 'Remboursement', CORRECTION: 'Correction',
        ANNULATION: 'Annulation'},
    /* rangee des chiffres d'un clavier AZERTY (douchette) : 1234567890 */
    AZERTY: '&é"\'(-è_çà',

    initComponent: function () {
        var me = this, aujourdhui = new Date();
        if (!Ext.util.CSS.getRule('.tm-ligne-solde .x-grid-cell-inner')) {
            Ext.util.CSS.createStyleSheet('.tm-ligne-solde .x-grid-cell-inner{font-weight:bold;color:#15803d}'
                    + '.tm-fiche-tete{font-size:13px;line-height:1.6}', 'tm-styles');
        }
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
        /* point 5 : mouvements du ticket, pagines et tries dans l'ecran (tri sur toutes les pages) */
        me.mouvements = Ext.create('Ext.data.Store', {
            fields: [{name: 'tri', type: 'int'}, 'le', 'libelle', {name: 'montantSigne', type: 'int'}, {name: 'soldeApres', type: 'int'},
                'par', 'motif', 'id'],
            pageSize: 8, remoteSort: true, sorters: [{property: 'tri', direction: 'DESC'}],
            proxy: {type: 'memory', enablePaging: true, data: [], reader: {type: 'json'}}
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
                    st.getProxy().extraParams = me.filtresAccords();
                },
                load: function (st, recs, ok) {
                    var o = st.getProxy().getReader().rawData || {};
                    me.down('#tmAccResume').update(!ok || o.success === false ? '<span style="color:#b91c1c">' + me.e(o.msg || 'Liste indisponible (droit ou connexion).') + '</span>'
                            : '<span class="tm-acc-resume">' + o.total + ' essai(s) — ' + o.acceptes + ' accepté(s) — ' + o.refuses + ' refusé(s)</span>');
                }
            }
        });
        var montant = function (texte, champ, flex) {
            return {text: texte, dataIndex: champ, flex: flex || 1, minWidth: 80, align: 'right', renderer: function (v) {
                    return me.f(v);
                }};
        };
        var exports = function (onglet) {
            return [{xtype: 'button', itemId: 'tmExp' + onglet + 'Pdf', text: 'Imprimer (A4)', iconCls: 'printable', cls: 'ordo-btn',
                    handler: function () {
                        me.exporter(onglet, 'pdf');
                    }},
                {xtype: 'button', itemId: 'tmExp' + onglet + 'Csv', text: 'CSV', cls: 'ordo-btn', handler: function () {
                        me.exporter(onglet, 'csv');
                    }},
                {xtype: 'button', itemId: 'tmExp' + onglet + 'Xlsx', text: 'Excel', cls: 'ordo-btn', handler: function () {
                        me.exporter(onglet, 'xlsx');
                    }}];
        };
        var accordChamps = function (prefixe, toucheFn) {
            return [{xtype: 'textfield', itemId: prefixe + 'Badge', inputType: 'password', fieldLabel: 'Responsable',
                    labelWidth: 85, width: 270, emptyText: 'Badge, ou code PIN', inputAttrTpl: 'autocomplete="off"',
                    listeners: {specialkey: function (f, e) {
                            toucheFn(e);
                        }}},
                {xtype: 'textfield', itemId: prefixe + 'Pin', inputType: 'password', fieldLabel: 'Code PIN',
                    labelWidth: 65, width: 140, margin: '0 0 0 8', maxLength: 4, enforceMaxLength: true,
                    inputAttrTpl: 'autocomplete="off" inputmode="numeric"',
                    listeners: {specialkey: function (f, e) {
                            toucheFn(e);
                        }}}];
        };
        Ext.applyIf(me, {
            items: [{
                    title: 'Ticket', itemId: 'tmOngletTicket', layout: {type: 'hbox', align: 'stretch'}, items: [{
                            /* partie gauche : le ticket et ses mouvements */
                            xtype: 'container', itemId: 'tmColTicket', flex: 11, autoScroll: true, padding: '10 8 10 12', items: [{
                                    xtype: 'container', layout: 'hbox', margin: '0 0 8 0', items: [
                                        {xtype: 'textfield', itemId: 'tmNumero', fieldLabel: 'N° du ticket', labelWidth: 85, width: 300,
                                            emptyText: 'Saisir ou scanner (TM...)', enableKeyEvents: true, selectOnFocus: true,
                                            inputAttrTpl: 'autocomplete="off"',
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
                                    xtype: 'container', itemId: 'tmFiche', items: [
                                        {xtype: 'component', itemId: 'tmFicheTete', html: ''},
                                        {xtype: 'gridpanel', itemId: 'tmMouvements', hidden: true, height: 248, margin: '6 0 0 0',
                                            store: me.mouvements, cls: 'tm-mouvements', enableColumnHide: false,
                                            columns: [
                                                {text: 'Le', dataIndex: 'tri', width: 118, renderer: function (v, m, r) {
                                                        return me.e(r.get('le'));
                                                    }},
                                                {text: 'Mouvement', dataIndex: 'libelle', flex: 1, minWidth: 95},
                                                {text: 'Montant', dataIndex: 'montantSigne', width: 90, align: 'right', renderer: function (v) {
                                                        return (v < 0 ? '-' : '+') + me.f(Math.abs(v));
                                                    }},
                                                {text: 'Solde', dataIndex: 'soldeApres', width: 85, align: 'right', renderer: function (v) {
                                                        return me.f(v);
                                                    }},
                                                {text: 'Par', dataIndex: 'par', flex: 1, minWidth: 90},
                                                {text: 'Motif', dataIndex: 'motif', flex: 1, minWidth: 80, renderer: function (v) {
                                                        return me.e(v);
                                                    }}],
                                            dockedItems: [{xtype: 'pagingtoolbar', itemId: 'tmMvtPages', dock: 'bottom', store: me.mouvements,
                                                    displayInfo: true, displayMsg: 'Mouvements {0} à {1} sur {2}', emptyMsg: 'Aucun mouvement'}]},
                                        {xtype: 'component', itemId: 'tmHistorique', html: ''}
                                    ]
                                }]
                        }, {
                            /* partie droite : remboursement, reimpression, gestion */
                            xtype: 'container', itemId: 'tmColGestion', flex: 9, autoScroll: true, padding: '10 12 10 8', items: [{
                                    xtype: 'container', itemId: 'tmRembourser', hidden: true, items: [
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
                                        /* point 2 : code imprime sur le ticket du client, jamais affiche (champ masque) */
                                        {xtype: 'textfield', itemId: 'tmCode', inputType: 'password', fieldLabel: 'Code du ticket (4 chiffres)',
                                            labelWidth: 200, width: 280, maxLength: 4, enforceMaxLength: true, hidden: true, selectOnFocus: true,
                                            inputAttrTpl: 'autocomplete="off" inputmode="numeric"', emptyText: 'imprimé sur le ticket',
                                            listeners: {
                                                change: function () {
                                                    me.annulerConfirmation();
                                                },
                                                specialkey: function (f, e) {
                                                    me.touche(e);
                                                }
                                            }},
                                        {xtype: 'container', itemId: 'tmApprobation', hidden: true, layout: 'hbox', margin: '4 0 4 0',
                                            items: accordChamps('tmApprob', function (e) {
                                                me.touche(e);
                                            })},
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
                                    xtype: 'component', itemId: 'tmMessage', margin: '8 0 0 0', html: ''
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
                                    xtype: 'container', itemId: 'tmDuplicata', hidden: true, margin: '10 0 0 0', items: [
                                        {xtype: 'container', layout: 'hbox', items: [
                                                {xtype: 'button', itemId: 'tmReimprimerTicket', text: 'Réimprimer le ticket monnaie (DUPLICATA)', iconCls: 'printable',
                                                    cls: 'ordo-btn', handler: function () {
                                                        me.reimprimerTicket();
                                                    }},
                                                {xtype: 'button', itemId: 'tmDupAnnuler', text: 'Annuler (Échap)', cls: 'ordo-btn', margin: '0 0 0 8', hidden: true,
                                                    handler: function () {
                                                        me.annulerDuplicata();
                                                    }}]},
                                        /* point 2 : le DUPLICATA porte un nouveau code ; un responsable donne son accord */
                                        {xtype: 'container', itemId: 'tmDupAccord', hidden: true, layout: 'hbox', margin: '4 0 0 0',
                                            items: accordChamps('tmDup', function (e) {
                                                if (e.getKey() === e.ENTER) {
                                                    me.reimprimerTicket();
                                                } else if (e.getKey() === e.ESC) {
                                                    me.annulerDuplicata();
                                                }
                                            })}
                                    ]
                                }, {
                                    /* lot 7 : correction, rattachement (D5) et blocage, par un responsable ; confirmation dans le bouton */
                                    xtype: 'fieldset', itemId: 'tmGestion', title: 'Gestion du ticket (responsable)', hidden: true, margin: '12 0 0 0',
                                    layout: 'anchor', defaults: {margin: '4 0 4 0', anchor: '100%'}, items: [
                                        {xtype: 'textfield', itemId: 'tmGestMotif', fieldLabel: 'Motif (obligatoire)', labelWidth: 120, maxLength: 250,
                                            enforceMaxLength: true, listeners: {specialkey: function (f, e) {
                                                    me.toucheGestion(e, null);
                                                }}},
                                        {xtype: 'container', itemId: 'tmCorrection', layout: 'hbox', items: [
                                                {xtype: 'combobox', itemId: 'tmCorrSens', fieldLabel: 'Correction', labelWidth: 120, width: 240, editable: false,
                                                    queryMode: 'local', forceSelection: true, store: [[1, 'Crédit (+)'], [-1, 'Débit (−)']], value: 1,
                                                    listeners: {change: function () {
                                                            me.annulerGestion();
                                                        }}},
                                                {xtype: 'numberfield', itemId: 'tmCorrMontant', fieldLabel: 'Montant', labelWidth: 55, width: 150, margin: '0 0 0 8',
                                                    minValue: 1, allowDecimals: false, hideTrigger: true, enableKeyEvents: true, listeners: {
                                                        change: function () {
                                                            me.annulerGestion();
                                                        },
                                                        specialkey: function (f, e) {
                                                            me.toucheGestion(e, 'correction');
                                                        }}}
                                            ]},
                                        {xtype: 'combobox', itemId: 'tmCorrOrigine', fieldLabel: 'Mouvement corrigé', labelWidth: 120, editable: false,
                                            queryMode: 'local', valueField: 'id', displayField: 'libelle', emptyText: '(aucun : correction libre)',
                                            store: Ext.create('Ext.data.Store', {fields: ['id', 'libelle']}), listeners: {change: function () {
                                                    me.annulerGestion();
                                                }}},
                                        {xtype: 'container', itemId: 'tmCorrBoutons', layout: 'hbox', items: [
                                                {xtype: 'button', itemId: 'tmCorrValider', text: 'Corriger', cls: 'ordo-btn-primaire',
                                                    handler: function () {
                                                        me.gerer('correction');
                                                    }}]},
                                        {xtype: 'container', itemId: 'tmRattachement', layout: 'hbox', items: [
                                                {xtype: 'textfield', itemId: 'tmRattClient', fieldLabel: 'N° de fiche client', labelWidth: 120, width: 260,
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
                        }]
                }, {
                    title: 'Liste', itemId: 'tmOngletListe', layout: 'fit',
                    dockedItems: [{xtype: 'toolbar', dock: 'top', itemId: 'tmBarreListe', items: [
                                {xtype: 'datefield', itemId: 'tmDu', fieldLabel: 'Du', labelWidth: 22, width: 135, format: 'd/m/Y', value: aujourdhui, maxValue: aujourdhui},
                                {xtype: 'datefield', itemId: 'tmAu', fieldLabel: 'au', labelWidth: 20, width: 133, format: 'd/m/Y', value: aujourdhui, maxValue: aujourdhui,
                                    plugins: [{ptype: 'champperiode', debut: 'tmDu', declencher: 'tmListeChercher', libelle: 'Période', largeur: 230}]},
                                {xtype: 'combobox', itemId: 'tmDateSur', fieldLabel: 'Date de', labelWidth: 50, width: 160, editable: false, queryMode: 'local',
                                    value: 'mouvement', store: [['mouvement', 'mouvement'], ['creation', 'création']]},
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
                            ]}, {xtype: 'toolbar', dock: 'top', itemId: 'tmBarreListe2', items: [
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
                                '->'].concat(exports('Liste'))}, {xtype: 'pagingtoolbar', dock: 'bottom', store: me.liste, displayInfo: true, items: ['-', {xtype: 'component', itemId: 'tmTotaux', html: ''}]}],
                    items: [{xtype: 'gridpanel', itemId: 'tmGrille', store: me.liste, viewConfig: {
                                getRowClass: function (r) {
                                    return r.get('statut') === 'SOLDE' ? 'tm-ligne-solde' : '';
                                }}, columns: [
                                {text: 'N°', dataIndex: 'numero', flex: 1.2, minWidth: 115},
                                {text: 'Créé le', dataIndex: 'le', flex: 1.2, minWidth: 115},
                                {text: 'État', dataIndex: 'statut', flex: 0.8, minWidth: 75, renderer: function (v) {
                                        return me.ETATS[v] || v;
                                    }},
                                {text: 'Client', dataIndex: 'client', flex: 2, minWidth: 140, renderer: function (v) {
                                        return me.e(v);
                                    }},
                                {text: 'Vente', dataIndex: 'vente', flex: 1.1, minWidth: 100},
                                montant('Initial', 'initial'), montant('Utilisé', 'utilise'), montant('Remboursé', 'rembourse'),
                                montant('Filtre', 'montantFiltre'), montant('Solde', 'solde')],
                            listeners: {itemclick: function (g, rec) {
                                    me.ouvrirTicket(rec.get('numero'));
                                }}}]
                }, {
                    title: 'Inventaire', itemId: 'tmOngletInventaire', layout: 'border', tabConfig: {hidden: true},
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
                                {xtype: 'button', itemId: 'tmInvImprimer', text: "Imprimer l'inventaire (ticket)", iconCls: 'printable', cls: 'ordo-btn', hidden: true, handler: function () {
                                        me.imprimerInventaire();
                                    }},
                                '->'].concat(exports('Inventaire'))}],
                    items: [{region: 'north', xtype: 'container', padding: '6 10 4 10', items: [
                                {xtype: 'component', itemId: 'tmInvResume', html: ''},
                                {xtype: 'component', itemId: 'tmInvMessage', html: ''}]},
                        {region: 'center', xtype: 'gridpanel', itemId: 'tmInvGrille', store: me.inventaire, columns: [
                                {text: 'N°', dataIndex: 'numero', flex: 1, minWidth: 115},
                                {text: 'Créé le', dataIndex: 'le', flex: 1, minWidth: 115},
                                montant('Initial', 'initial', 0.8), montant('Solde', 'solde', 0.8),
                                {text: 'Alertes', dataIndex: 'alertes', flex: 2, minWidth: 120, renderer: function (v) {
                                        return v ? '<span style="color:#b45309">' + me.e(v) + '</span>' : '';
                                    }}]},
                        {region: 'east', width: 400, split: true, layout: {type: 'vbox', align: 'stretch'}, items: [
                                {xtype: 'gridpanel', itemId: 'tmInvAlertes', title: 'Alertes (à vérifier, ce ne sont pas des preuves)', flex: 1,
                                    store: me.inventaireAlertes, columns: [
                                        {text: 'Alerte', dataIndex: 'libelle', flex: 1.2, minWidth: 110},
                                        {text: 'Ticket ou caissier', dataIndex: 'sujet', flex: 1, minWidth: 100},
                                        {text: 'Détail', dataIndex: 'detail', flex: 1.5, minWidth: 100}]},
                                {xtype: 'gridpanel', itemId: 'tmInvHistorique', title: 'Inventaires validés', flex: 1, store: me.inventaires, columns: [
                                        {text: 'Au', dataIndex: 'jour', width: 85, renderer: function (v) {
                                                return v ? v.split('-').reverse().join('/') : '';
                                            }},
                                        {text: 'Tickets', dataIndex: 'nombre', width: 60, align: 'right'},
                                        montant('Encours', 'encours'),
                                        {text: 'Contrôleur', dataIndex: 'controleur', flex: 1, minWidth: 90}],
                                    listeners: {itemclick: function (g, rec) {
                                            me.ouvrirInventaire(rec.get('id'));
                                        }}}]}]
                }, {
                    title: 'Accords', itemId: 'tmOngletAccords', layout: 'fit', tabConfig: {hidden: true},
                    dockedItems: [{xtype: 'toolbar', dock: 'top', itemId: 'tmBarreAccords', items: [
                                {xtype: 'datefield', itemId: 'tmAccDu', fieldLabel: 'Du', labelWidth: 22, width: 135, format: 'd/m/Y', value: aujourdhui, maxValue: aujourdhui},
                                {xtype: 'datefield', itemId: 'tmAccAu', fieldLabel: 'au', labelWidth: 20, width: 133, format: 'd/m/Y', value: aujourdhui, maxValue: aujourdhui,
                                    plugins: [{ptype: 'champperiode', debut: 'tmAccDu', declencher: 'tmAccChercher', libelle: 'Période', largeur: 230}]},
                                {xtype: 'button', itemId: 'tmAccChercher', text: 'Rechercher', iconCls: 'searchicon', cls: 'ordo-btn-primaire', handler: function () {
                                        me.accords.load();
                                    }},
                                '-', {xtype: 'component', itemId: 'tmAccResume', html: ''},
                                '->'].concat(exports('Accords'))}],
                    items: [{xtype: 'gridpanel', itemId: 'tmAccGrille', store: me.accords, columns: [
                                {text: 'Le', dataIndex: 'le', flex: 1.2, minWidth: 125},
                                {text: 'Opération', dataIndex: 'operation', flex: 1, minWidth: 95},
                                {text: 'Ticket', dataIndex: 'ticket', flex: 1, minWidth: 110},
                                montant('Montant', 'montant', 0.8),
                                {text: 'Opérateur', dataIndex: 'operateur', flex: 1.2, minWidth: 110},
                                {text: 'Responsable', dataIndex: 'responsable', flex: 1.2, minWidth: 110},
                                {text: 'Moyen', dataIndex: 'moyen', flex: 1, minWidth: 95},
                                {text: 'Résultat', dataIndex: 'resultat', flex: 0.8, minWidth: 75, renderer: function (v) {
                                        return '<span style="font-weight:bold;color:' + (v === 'Refusé' ? '#b91c1c' : '#15803d') + '">' + me.e(v) + '</span>';
                                    }},
                                {text: 'Motif du refus', dataIndex: 'motif', flex: 1.3, minWidth: 110},
                                {text: 'Poste', dataIndex: 'poste', flex: 1, minWidth: 90}]}]
                }]
        });
        me.callParent(arguments);
        /* point 1 : chaque onglet se recharge a chaque ouverture, filtres en place (page courante de la liste) */
        me.on('tabchange', function (tp, onglet) {
            if (onglet.itemId === 'tmOngletListe') {
                if (me.listeChargee) {
                    me.liste.load();
                } else {
                    me.listeChargee = true;
                    me.chargerListe();
                }
            } else if (onglet.itemId === 'tmOngletAccords') {
                me.accords.load();
            } else if (onglet.itemId === 'tmOngletInventaire') {
                me.calculerInventaire();
            } else if (onglet.itemId === 'tmOngletTicket') {
                me.relireTicket();
            }
        });
        me.on('afterrender', function () {
            me.chargerDroits();
            Ext.defer(function () {
                me.down('#tmNumero').focus(true);
            }, 200);
        });
    },

    /* point 3 : « Inventaire » et « Accords » ne se montrent qu'avec leur droit (le serveur refait le controle) */
    chargerDroits: function () {
        var me = this;
        Ext.Ajax.request({
            method: 'GET', url: '../api/v1/tickets-monnaie/droits', timeout: 30000,
            success: function (r) {
                var o = Ext.JSON.decode(r.responseText, true) || {};
                if (me.isDestroyed) {
                    return;
                }
                me.droits = {inventaire: !!o.inventaire, accords: !!o.accords};
                me.down('#tmOngletInventaire').tab.setVisible(me.droits.inventaire);
                me.down('#tmOngletAccords').tab.setVisible(me.droits.accords);
            }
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

    filtresAccords: function () {
        var me = this, d = function (id) {
            var v = me.down('#' + id).getValue();
            return v ? Ext.Date.format(v, 'Y-m-d') : '';
        };
        return {du: d('tmAccDu'), au: d('tmAccAu')};
    },

    /* point 3 : impression A4 (PDF dans un nouvel onglet) et export CSV / Excel, avec les filtres de l'ecran */
    exporter: function (onglet, format) {
        var me = this, p, url;
        if (onglet === 'Liste') {
            p = me.filtres();
            url = '../api/v1/tickets-monnaie/liste/export';
        } else if (onglet === 'Accords') {
            p = me.filtresAccords();
            url = '../api/v1/tickets-monnaie/accords/export';
        } else {
            var j = me.down('#tmInvDate').getValue();
            p = {jour: j ? Ext.Date.format(j, 'Y-m-d') : ''};
            url = '../api/v1/tickets-monnaie/inventaire/export';
        }
        p.format = format;
        me.derniereExportation = url + '?' + Ext.Object.toQueryString(p);
        window.open(me.derniereExportation, format === 'pdf' ? '_blank' : '_self');
    },

    chargerListe: function () {
        this.liste.loadPage(1);
    },

    ouvrirTicket: function (numero) {
        var me = this;
        me.ouvertureDepuisListe = true;
        me.setActiveTab(me.down('#tmOngletTicket'));
        me.ouvertureDepuisListe = false;
        me.down('#tmNumero').setValue(numero);
        me.chercher();
    },

    /* point 1 : retour sur « Ticket » : le ticket affiche est relu (solde, mouvements), sans toucher a une saisie */
    relireTicket: function () {
        var me = this;
        if (!me.ticket || me.ouvertureDepuisListe || me.confirmation || me.enCours || me.dupConfirmation || me.gestConfirm) {
            return;
        }
        var numero = me.ticket.numero;
        Ext.Ajax.request({
            method: 'GET', url: '../api/v1/tickets-monnaie/' + encodeURIComponent(numero),
            success: function (r) {
                var o = Ext.JSON.decode(r.responseText, true) || {};
                if (o.success && me.ticket && me.ticket.numero === numero && !me.confirmation && !me.enCours) {
                    var code = me.down('#tmCode').getValue();
                    me.ticket = o.data;
                    me.afficher(o.data);
                    me.down('#tmCode').setValue(code);
                }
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

    /* douchette en AZERTY : la rangee du haut donne les chiffres */
    chiffres: function (t) {
        var me = this;
        return String(t || '').replace(/[&é"'(\-è_çà]/g, function (c) {
            return String((me.AZERTY.indexOf(c) + 1) % 10);
        });
    },

    /* point 2 : le code-barres du ticket porte le numero suivi du code (TM + 14 chiffres) : le code va dans le champ
     * masque, seul le numero reste affiche */
    lireScan: function (saisie) {
        var s = Ext.String.trim(this.chiffres(saisie)).replace(/\s+/g, '').toUpperCase(), m = /^(TM\d{10})(\d{4})$/.exec(s);
        return m ? {numero: m[1], code: m[2]} : {numero: s, code: null};
    },

    chercher: function () {
        var me = this, lu = me.lireScan(me.down('#tmNumero').getValue() || ''), numero = lu.numero;
        me.annulerConfirmation();
        me.annulerDuplicata();
        me.down('#tmApres').hide();
        me.message('');
        me.down('#tmImpression').update('');
        me.down('#tmNumero').setValue(numero);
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
                if (lu.code && o.data.codeRequis) {
                    me.down('#tmCode').setValue(lu.code);
                }
            },
            failure: function (r) {
                var o = Ext.JSON.decode(r.responseText, true) || {};
                me.message(o.msg || 'Recherche impossible (connexion).');
            }
        });
    },

    /* etat du code de controle, sans jamais le code */
    texteCode: function (t) {
        if (!t.codeRequis) {
            return 'émis avant le code de contrôle';
        }
        if (!t.codeImprime) {
            return '<span style="color:#b91c1c">non imprimé : réimprimez le ticket (DUPLICATA)</span>';
        }
        if (t.codeBloque) {
            return '<span style="color:#b91c1c">bloqué après ' + t.codeEchecs + ' essais faux : réimprimez le ticket (DUPLICATA)</span>';
        }
        return 'imprimé sur le ticket' + (t.codeEchecs ? ' — <span style="color:#b45309">' + t.codeEchecs + ' essai(s) faux</span>' : '');
    },

    afficher: function (t) {
        var me = this, tete = me.down('#tmFicheTete'), volet = me.down('#tmRembourser');
        me.down('#tmDuplicata').setVisible(!!(t && t.vente));
        me.afficherGestion(t);
        if (!t) {
            tete.update('');
            me.down('#tmHistorique').update('');
            me.down('#tmMouvements').hide();
            me.mouvements.getProxy().data = [];
            me.mouvements.loadPage(1);
            volet.hide();
            return;
        }
        var rang = 0;
        me.mouvements.getProxy().data = (t.mouvements || []).map(function (m) {
            return {tri: rang++, le: m.le, libelle: me.TYPES[m.type] || m.type, montantSigne: (m.soldeApres < m.soldeAvant ? -1 : 1) * m.montant,
                soldeApres: m.soldeApres, par: m.par, motif: m.motif, id: m.id};
        });
        me.down('#tmMouvements').show();
        me.mouvements.loadPage(1);
        var historique = (t.historique || []).map(function (h) {
            return '<tr><td>' + me.e(h.le) + '</td><td>' + me.e(h.action) + '</td><td>' + me.e(h.detail) + '</td><td>' + me.e(h.par)
                    + '</td><td>' + me.e(h.motif) + '</td></tr>';
        }).join('');
        tete.update('<div class="tm-fiche tm-fiche-tete">'
                + '<div><b>Ticket ' + me.e(t.numero) + '</b> — ' + me.e(me.ETATS[t.statut] || t.statut)
                + (t.vente ? ' — vente ' + me.e(t.vente) : '') + ' — créé le ' + me.e(t.le) + '</div>'
                + '<div class="tm-client">Client : ' + (t.anonyme ? 'anonyme' : me.e(t.client)) + '</div>'
                + '<div>Montant initial : <b class="tm-initial">' + me.f(t.initial) + '</b> &nbsp; Solde : <b class="tm-solde">'
                + me.f(t.solde) + '</b></div>'
                + '<div class="tm-code">Code de contrôle : ' + me.texteCode(t) + '</div></div>');
        me.down('#tmHistorique').update(historique ? '<table class="tm-historique" style="border-collapse:collapse;margin-top:6px;font-size:12px">'
                + '<tr><th align="left">Le</th><th align="left">Action</th><th align="left">Détail</th><th align="left">Par</th>'
                + '<th align="left">Motif</th></tr>' + historique + '</table>' : '');
        var remboursable = t.statut === 'EN_COURS' && t.solde > 0 && me.peutRembourser;
        volet.setVisible(remboursable);
        me.down('#tmCode').setVisible(!!t.codeRequis);
        me.down('#tmCode').setValue('');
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

    code: function () {
        var v = this.chiffres(this.down('#tmCode').getValue() || '').replace(/\s+/g, '');
        return v || null;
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
        if (t.codeRequis && !me.code()) {
            me.message(t.codeImprime ? 'Saisissez ou scannez le code de contrôle imprimé sur le ticket du client.'
                    : 'Ce ticket n\'a pas de code de contrôle imprimé : réimprimez-le (DUPLICATA, accord d\'un responsable).');
            me.down('#tmCode').focus(true, 80);
            return;
        }
        if (t.codeRequis && !/^\d{4}$/.test(me.code())) {
            me.message('Le code de contrôle a 4 chiffres.');
            me.down('#tmCode').focus(true, 80);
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
                approbateurPin: me.down('#tmApprobPin').getValue() || null, code: t.codeRequis ? me.code() : null},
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
                rattacher = !!(t && me.peutRattacher && t.statut !== 'ANNULE' && t.anonyme);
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
        me.down('#tmCorrBoutons').setVisible(corriger);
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
            if (o.codeRefus) {
                /* point 2 : code faux, absent ou bloque : le champ est vide, le compteur d'essais relu */
                me.annulerConfirmation();
                me.down('#tmCode').setValue('');
                if (me.ticket) {
                    me.ticket.codeEchecs = o.codeEchecs;
                    me.ticket.codeBloque = o.codeRefus === 'BLOQUE' || o.codeEchecs >= 5;
                }
                me.message(o.msg || 'Code de contrôle refusé.');
                me.down('#tmCode').focus(true, 80);
                return;
            }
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

    /* ---------------- reimpression du ticket (DUPLICATA) ---------------- */

    annulerDuplicata: function () {
        var me = this;
        me.dupConfirmation = false;
        if (me.down('#tmDupAccord')) {
            me.down('#tmDupAccord').hide();
            me.down('#tmDupAnnuler').hide();
            me.down('#tmDupBadge').setValue('');
            me.down('#tmDupPin').setValue('');
            me.down('#tmReimprimerTicket').setText('Réimprimer le ticket monnaie (DUPLICATA)');
        }
    },

    /* point 2 : un ticket avec code se reimprime avec l'accord d'un responsable (nouveau code) ; premier clic : les
     * champs de l'accord et la question dans le bouton ; Entree ou second clic : l'envoi */
    reimprimerTicket: function () {
        var me = this, t = me.ticket;
        if (!t || me.enCoursDup) {
            return;
        }
        var corps = {};
        if (t.codeRequis) {
            var badge = me.down('#tmDupBadge').getValue(), pin = me.down('#tmDupPin').getValue();
            if (!me.dupConfirmation) {
                me.dupConfirmation = true;
                me.down('#tmDupAccord').show();
                me.down('#tmDupAnnuler').show();
                me.down('#tmReimprimerTicket').setText('Réimprimer avec un nouveau code (accord du responsable)');
                me.down('#tmImpression').update('<div class="tm-impression" style="color:#6b7280">Un responsable scanne son badge, ou tape son code PIN. '
                        + 'Le nouveau ticket remplace l\'ancien : l\'ancien code ne rembourse plus.</div>');
                me.down('#tmDupBadge').focus(true, 80);
                return;
            }
            if (!badge && !pin) {
                me.down('#tmDupBadge').focus(true, 80);
                return;
            }
            corps = {approbateurBadge: badge || null, approbateurPin: pin || null};
        }
        me.enCoursDup = true;
        me.down('#tmReimprimerTicket').disable();
        Ext.Ajax.request({
            method: 'POST', url: '../api/v1/tickets-monnaie/' + encodeURIComponent(t.numero) + '/reimpression', timeout: 60000,
            jsonData: corps,
            callback: function (opt, succes, r) {
                var o = Ext.JSON.decode(r.responseText, true) || {};
                me.enCoursDup = false;
                me.down('#tmReimprimerTicket').enable();
                if (!o.success && o.approbationRequise) {
                    me.down('#tmDupPin').setValue('');
                    if (!o.pinRequis) {
                        me.down('#tmDupBadge').setValue('');
                    }
                    me.down('#tmImpression').update('<div class="tm-impression" style="color:#b91c1c">' + me.e(o.msg) + '</div>');
                    (o.pinRequis ? me.down('#tmDupPin') : me.down('#tmDupBadge')).focus(true, 80);
                    return;
                }
                me.annulerDuplicata();
                me.down('#tmImpression').update(o.success ? '<div class="tm-impression" style="color:#15803d">Ticket réimprimé (DUPLICATA)'
                        + (o.nouveauCode ? ' avec un nouveau code de contrôle : l\'ancien ticket ne rembourse plus.' : '.') + '</div>'
                        : '<div class="tm-impression" style="color:#b45309">' + me.e(o.msg || "Le ticket n'a pas pu être imprimé.") + '</div>');
                if (o.success && o.nouveauCode) {
                    me.relireTicket();
                }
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
