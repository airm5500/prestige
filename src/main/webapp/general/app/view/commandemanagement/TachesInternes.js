/* global Ext, PrestigeConfirmation */

/*
 * Plan du 14/12, point 9 (décisions du 15/12) : menu « Tâches en attente » (GESTION DES COMMANDES), aussi ouvert par
 * l'icône de l'en-tête. Le système crée les tâches à la validation d'une vente, sans rien demander à la caissière :
 *  - boîte ouverte (déconditionnement) : apporter une boîte de la réserve au rayon si besoin ;
 *  - prix modifié à la vente : deux boutons côte à côte, « Vente 1 503 » (garde le prix de la vente ; report sur la fiche
 *    article en option, cochée par défaut) et « Fiche 1 003 » (garde le prix de la fiche article) ;
 *  - vente à stock nul (vente forcée) : vérifier le stock et la commande ;
 *  - BL à TVA incohérente (28/12), lu sur les bons entrés : la loupe ouvre le bon dans l'état de contrôle des achats pour
 *    le corriger (la tâche disparaît) ; la coche garde la TVA. « Vider les tâches » ne les touche pas.
 * Confirmation dans l'icône, aucune fenêtre ; messages dans la page. Onglet « Rapport » : tâches par caissière.
 * 15/12 : onglet « Messages » (messages entre collègues, MessagesInternes.js), ouvert à tout utilisateur connecté ; sans
 * le droit des tâches, seul cet onglet est montré. Ouverture ciblée (toasts, icônes de l'en-tête) : allerA(cible).
 */
Ext.define('testextjs.view.commandemanagement.TachesInternes', {
    extend: 'Ext.tab.Panel',
    xtype: 'tachesinternes',
    title: 'Tâches en attente',
    requires: ['testextjs.view.commun.ChampPeriode', 'testextjs.view.commandemanagement.MessagesInternes'],

    statics: {
        /* journaux d'appaul du 26/12 : 2 000 taches affichees d'un coup figeaient l'ecran 7,3 s */
        PAR_PAGE: 50,
        TYPES: {DECONDITIONNEMENT: 'Boîte ouverte', PRIX_MODIFIE: 'Prix modifié', VENTE_STOCK_NUL: 'Vente à stock nul', BL_TVA: 'BL TVA incohérente'},
        ETATS: {EN_ATTENTE: 'En attente', FAITE: 'Faite', ANNULEE: 'Annulée (vente annulée)'},
        enAttente: function (r, type) {
            return r.get('statut') === 'EN_ATTENTE' && (!type || type === r.get('type'));
        },
        /* demande du 22/12 : texte complet de la cellule au survol (les colonnes etroites le coupent). Encode deux fois :
           une pour l'attribut, une pour l'info-bulle, qui affiche du HTML. `lignes` : une ou plusieurs lignes de texte. */
        survol: function (m, lignes, style) {
            var texte = Ext.Array.map(Ext.Array.clean(Ext.Array.from(lignes)), function (l) {
                return Ext.String.htmlEncode(String(l));
            }).join('<br>');
            m.tdAttr = (style ? 'style="' + style + '" ' : '') + (texte ? 'data-qtip="' + Ext.String.htmlEncode(texte) + '"' : '');
        },
        /* demande du 22/12 : le choix du prix etait une coche et une corbeille, prise pour une suppression. Deux boutons
           nommes, avec le prix que chacun garde. */
        boutonsPrix: function (r) {
            var T = testextjs.view.commandemanagement.TachesInternes;
            if (!T.enAttente(r, 'PRIX_MODIFIE')) {
                return '';
            }
            var montant = function (v) {
                return v === null || v === undefined || v === '' ? '' : Ext.util.Format.number(Number(v), '0,000').replace(/[.,]/g, ' ');
            }, fiche = r.get('prixFiche');
            var bouton = function (choix, nom, prix, infobulle) {
                return '<button type="button" class="tache-prix tache-prix-' + choix + '" data-choix="' + choix + '" data-qtip="'
                        + Ext.String.htmlEncode(infobulle) + '">' + nom + ' <b>' + montant(prix) + '</b></button>';
            };
            return bouton('vente', 'Vente', r.get('nouveauPrix'), 'Garder le prix de la vente : ' + montant(r.get('nouveauPrix'))
                    + '. Il devient le prix de la fiche article si la case « le reporter » est cochée.')
                    + bouton('fiche', 'Fiche', fiche, 'Garder le prix de la fiche article' + (montant(fiche) ? ' : ' + montant(fiche) : '') + '. La fiche ne change pas.');
        },
        /* colonne de texte simple : valeur encodee, complete au survol */
        texte: function (v, m) {
            testextjs.view.commandemanagement.TachesInternes.survol(m, v);
            return Ext.String.htmlEncode(v || '');
        }
    },

    initComponent: function () {
        var me = this, T = testextjs.view.commandemanagement.TachesInternes;
        var aujourdhui = new Date(), debut = Ext.Date.add(aujourdhui, Ext.Date.DAY, -30);
        var icone = function (infobulle, cls, condition, action) {
            return {iconCls: cls, tooltip: infobulle,
                getClass: function (v, m, r) {
                    return condition(r) ? cls : 'x-hide-display';
                },
                handler: function (grid, rowIndex, colIndex, item, e) {
                    var r = grid.getStore().getAt(rowIndex);
                    if (!condition(r)) {
                        return;
                    }
                    PrestigeConfirmation.icone(e.getTarget(), r.get('type') === 'BL_TVA' ? 'Garder cette TVA ?' : 'Confirmer ?', function () {
                        me.faite(r, action(r));
                    });
                }};
        };
        var store = Ext.create('Ext.data.Store', {
            fields: ['id', 'type', 'produitId', 'cip', 'libelle', {name: 'quantite', type: 'int'}, 'detail',
                {name: 'ancienPrix', useNull: true}, {name: 'nouveauPrix', useNull: true},
                {name: 'stockAvant', useNull: true}, 'venteId', 'venteRef', 'auteurId', 'auteur', 'creeLe', 'statut',
                'traiteePar', 'traiteeLe', {name: 'reportPrix', useNull: true}, {name: 'prixFiche', useNull: true},
                {name: 'stockRayon', useNull: true}, {name: 'stockDetail', useNull: true}, 'nomsDetail',
                {name: 'enRetard', type: 'boolean'}, 'message', 'blNumero', 'blEntree', {name: 'tva', useNull: true}],
            proxy: {type: 'ajax', url: '../api/v1/taches-internes', reader: {type: 'json', root: 'data'}},
            autoLoad: false, pageSize: T.PAR_PAGE, remoteSort: true,
            listeners: {
                beforeload: function (s, op) {
                    me.retirerConfirmation();
                    /* un nouveau tri montre le debut de la liste, pas la page ou l'on etait */
                    var tri = Ext.encode(Ext.Array.map(op.sorters || [], function (t) {
                        return [t.property, t.direction];
                    }));
                    if (s.triLu !== undefined && s.triLu !== tri) {
                        s.currentPage = 1;
                        op.page = 1;
                        op.start = 0;
                    }
                    s.triLu = tri;
                },
                load: function (s, recs, ok) {
                    var brut = s.getProxy().getReader().rawData || {};
                    if (brut.success === false) {
                        me.dire(brut.message || 'Lecture refusée.', true);
                    }
                    var total = s.getTotalCount() || 0;
                    /* « Vider les tâches » traite toutes les taches de la recherche, pas la seule page affichee */
                    me.aVider = brut.aVider || [];
                    /* tache cherchee : le serveur a rendu la page qui la contient */
                    if (brut.debut !== undefined && s.getCount()) {
                        s.currentPage = Math.floor(brut.debut / s.pageSize) + 1;
                    }
                    if (!s.getCount() && total > 0 && s.currentPage > 1) {
                        /* la derniere tache de la derniere page vient d'etre faite */
                        s.loadPage(Math.ceil(total / s.pageSize));
                        return;
                    }
                    me.down('#compte').update(total + ' tâche' + (total > 1 ? 's' : ''));
                    me.majVider();
                }
            }
        });
        var rapport = Ext.create('Ext.data.Store', {
            fields: ['auteurId', 'auteur', 'type', {name: 'nombre', type: 'int'}, {name: 'faites', type: 'int'},
                {name: 'enAttente', type: 'int'}, {name: 'annulees', type: 'int'}],
            proxy: {type: 'ajax', url: '../api/v1/taches-internes/rapport', reader: {type: 'json', root: 'data'}},
            autoLoad: false
        });
        /* onglet des taches : periode ouverte par defaut (retour Codex du 15/12, reproduit : une tache en attente plus
           ancienne que la periode etait comptee dans la pastille mais absente de la liste) ; rapport : 30 jours */
        var periode = function (prefixe, bouton) {
            return [{xtype: 'datefield', itemId: prefixe + 'Du', fieldLabel: 'Du', labelWidth: 22, width: 135,
                    format: 'd/m/Y', value: prefixe === 't' ? null : debut, maxValue: aujourdhui},
                {xtype: 'datefield', itemId: prefixe + 'Au', fieldLabel: 'au', labelWidth: 20, width: 133,
                    format: 'd/m/Y', value: aujourdhui, maxValue: aujourdhui,
                    plugins: [{ptype: 'champperiode', debut: prefixe + 'Du', declencher: bouton, libelle: 'Période',
                            largeur: 230}]}];
        };
        me.items = [{
                title: 'Tâches', itemId: 'ongletTaches', layout: {type: 'vbox', align: 'stretch'},
                dockedItems: [{xtype: 'toolbar', dock: 'top', items: [
                            {xtype: 'combobox', itemId: 'statut', fieldLabel: 'État', labelWidth: 30, width: 190,
                                editable: false, queryMode: 'local', value: 'EN_ATTENTE',
                                store: [['EN_ATTENTE', 'En attente'], ['FAITE', 'Faites'], ['ANNULEE', 'Annulées'],
                                    ['TOUTES', 'Toutes']]},
                            {xtype: 'combobox', itemId: 'type', fieldLabel: 'Type', labelWidth: 32, width: 210,
                                editable: false, queryMode: 'local', value: '',
                                store: [['', 'Tous'], ['DECONDITIONNEMENT', 'Boîtes ouvertes'],
                                    ['PRIX_MODIFIE', 'Prix modifiés'], ['VENTE_STOCK_NUL', 'Ventes à stock nul'],
                                    ['BL_TVA', 'BL TVA incohérente']]}
                        ].concat(periode('t', 'btnRechercher')).concat([
                            {xtype: 'button', itemId: 'btnRechercher', text: 'Rechercher', iconCls: 'fa fa-search',
                                handler: function () {
                                    me.recharger(true);
                                }},
                            '->', {xtype: 'component', itemId: 'compte', html: ''}
                        ])}, {xtype: 'toolbar', dock: 'top', items: [
                            /* plan du 17/12, point 1 : les taches en attente affichees passent « faites » d'un coup ;
                               confirmation dans le bouton (nombre de taches) */
                            {xtype: 'button', itemId: 'btnVider', text: 'Vider les tâches', iconCls: 'ic7 ic7-terminer', disabled: true,
                                tooltip: 'Marquer comme faites toutes les tâches en attente affichées (un prix modifié garde le prix de la fiche)',
                                handler: function (b) {
                                    var ids = me.idsAVider();
                                    if (!ids.length) {
                                        return;
                                    }
                                    PrestigeConfirmation.bouton(b, 'Confirmer : ' + ids.length + ' tâche' + (ids.length > 1 ? 's' : '') + ' ?', function () {
                                        me.vider(ids);
                                    });
                                }},
                            {xtype: 'tbspacer', width: 16},
                            {xtype: 'checkbox', itemId: 'reporterPrix', checked: true,
                                boxLabel: 'Prix de la vente gardé : le reporter sur la fiche article'},
                            {xtype: 'tbspacer', width: 16},
                            {xtype: 'component', itemId: 'message', html: ''}
                        ]}],
                items: [{
                        xtype: 'grid', itemId: 'grille', flex: 1, store: store,
                        bbar: {xtype: 'pagingtoolbar', store: store, displayInfo: true, displayMsg: 'Tâches {0} à {1} sur {2}', emptyMsg: 'Aucune tâche'},
                        emptyText: 'Aucune tâche.',
                        viewConfig: {getRowClass: function (r) {
                                return r.get('enRetard') ? 'tache-retard' : '';
                            }, listeners: {
                                refresh: function () {
                                    me.retirerConfirmation();
                                }
                            }},
                        listeners: {
                            afterrender: function (g) {
                                /* demande du 22/12 : apres un clic dans la liste, la navigation clavier de la grille (ExtJS)
                                   prend Entree et Espace ; sur un bouton de prix, la touche doit rester au bouton */
                                g.getEl().dom.addEventListener('keydown', function (ev) {
                                    if ((ev.key === 'Enter' || ev.key === ' ') && ev.target.closest && ev.target.closest('.tache-prix')) {
                                        ev.stopPropagation();
                                    }
                                }, true);
                            },
                            cellclick: function (vue, td, col, r, tr, ligne, e) {
                                var b = e.getTarget('.tache-prix');
                                if (!b || !T.enAttente(r, 'PRIX_MODIFIE')) {
                                    return;
                                }
                                var fiche = b.getAttribute('data-choix') === 'fiche';
                                me.retirerConfirmation();
                                me.confirmation = PrestigeConfirmation.icone(b, fiche ? 'Garder la fiche ?' : 'Garder la vente ?', function () {
                                    me.faite(r, !fiche && me.down('#reporterPrix').getValue() === true, fiche);
                                });
                            }
                        },
                        columns: [
                            {text: 'Créée le', dataIndex: 'creeLe', width: 120, renderer: function (v, m, r) {
                                    T.survol(m, [v, r.get('enRetard') ? 'Délai dépassé' : '']);
                                    return r.get('enRetard') ? '<b style="color:#b91c1c">' + v + '</b>' : v;
                                }},
                            {text: 'Type', dataIndex: 'type', width: 112, renderer: function (v, m) {
                                    T.survol(m, T.TYPES[v] || v);
                                    return T.TYPES[v] || v;
                                }},
                            {text: 'Article', dataIndex: 'libelle', width: 170, renderer: function (v, m, r) {
                                    return T.texte((r.get('cip') ? r.get('cip') + ' ' : '') + (v || ''), m);
                                }},
                            {text: 'Qté', dataIndex: 'quantite', width: 50, align: 'right', renderer: function (v, m, r) {
                                    return r.get('type') === 'BL_TVA' ? '' : v;
                                }},
                            {text: 'Tâche', dataIndex: 'message', flex: 1, minWidth: 220, renderer: function (v, m) {
                                    T.survol(m, v, 'white-space:normal');
                                    return Ext.String.htmlEncode(v || '');
                                }},
                            {text: 'Stock rayon', dataIndex: 'stockRayon', width: 80, align: 'right'},
                            /* plan du 17/12, point 1 : boite ouverte : stock restant du detail (la tache porte sur la boite) */
                            {text: 'Stock détail', dataIndex: 'stockDetail', width: 85, align: 'right', renderer: function (v, m, r) {
                                    if (v === null || v === undefined) {
                                        return '';
                                    }
                                    m.tdAttr = 'data-qtip="' + Ext.String.htmlEncode(Ext.String.htmlEncode('Stock restant du détail : '
                                            + (r.get('nomsDetail') || ''))) + '"';
                                    return v;
                                }},
                            {text: 'Par', dataIndex: 'auteur', width: 105, tooltip: 'Caissière de la vente, ou saisie du BL', renderer: T.texte},
                            {text: 'État', dataIndex: 'statut', width: 110, renderer: function (v, m, r) {
                                    var t = T.ETATS[v] || v, faite = v === 'FAITE' && r.get('traiteePar');
                                    /* qui a decide, quand, et ce que la fiche article est devenue */
                                    T.survol(m, [t, faite ? 'Par ' + r.get('traiteePar') + ' le ' + r.get('traiteeLe') : '',
                                        v !== 'FAITE' || r.get('type') !== 'PRIX_MODIFIE' ? '' : r.get('reportPrix') === 1
                                                ? 'Prix de la vente reporté sur la fiche article' : r.get('reportPrix') === 0
                                                ? 'Prix de la fiche article non modifié' : '']);
                                    if (faite) {
                                        t += '<br><span style="color:#64748b">' + Ext.String.htmlEncode(r.get('traiteePar'))
                                                + ' le ' + r.get('traiteeLe') + '</span>';
                                    }
                                    if (r.get('reportPrix') === 1) {
                                        t += '<br><span style="color:#64748b">prix reporté sur la fiche</span>';
                                    }
                                    return t;
                                }},
                            {xtype: 'actioncolumn', itemId: 'colonneActions', width: 188, align: 'center', sortable: false, menuDisabled: true,
                                renderer: function (v, m, r) {
                                    return T.boutonsPrix(r);
                                },
                                items: [
                                    {iconCls: 'act-ico act-voir', tooltip: 'Ouvrir ce BL dans l\'état de contrôle des achats',
                                        getClass: function (v, m, r) {
                                            return T.enAttente(r, 'BL_TVA') ? 'act-ico act-voir' : 'x-hide-display';
                                        },
                                        handler: function (grid, i) {
                                            var r = grid.getStore().getAt(i);
                                            if (T.enAttente(r, 'BL_TVA')) {
                                                prestigeOuvrirControleTva({numero: r.get('blNumero'), jour: String(r.get('blEntree')).substring(0, 10)});
                                            }
                                        }},
                                    icone('Fait', 'act-ico act-valider', function (r) {
                                        return T.enAttente(r) && r.get('type') !== 'PRIX_MODIFIE';
                                    }, function () {
                                        return false;
                                    })
                                ]}
                        ]
                    }]
            }, {
                title: 'Messages', itemId: 'ongletMessages', xtype: 'messagesinternes',
                listeners: {nonlus: function (m, n) {
                        m.setTitle(n > 0 ? 'Messages (' + n + ')' : 'Messages');
                    }}
            }, {
                title: 'Rapport', itemId: 'ongletRapport', layout: 'fit',
                dockedItems: [{xtype: 'toolbar', dock: 'top', items: periode('r', 'btnRapport').concat([
                            {xtype: 'button', itemId: 'btnRapport', text: 'Rechercher', iconCls: 'fa fa-search',
                                handler: function () {
                                    me.chargerRapport();
                                }}])}],
                items: [{
                        xtype: 'grid', itemId: 'grilleRapport', store: rapport, emptyText: 'Aucune tâche.',
                        columns: [
                            {text: 'Caissière', dataIndex: 'auteur', flex: 1, renderer: T.texte},
                            {text: 'Type', dataIndex: 'type', width: 150, renderer: function (v, m) {
                                    T.survol(m, T.TYPES[v] || v);
                                    return T.TYPES[v] || v;
                                }},
                            {text: 'Tâches', dataIndex: 'nombre', width: 90, align: 'right'},
                            {text: 'Faites', dataIndex: 'faites', width: 90, align: 'right'},
                            {text: 'En attente', dataIndex: 'enAttente', width: 90, align: 'right'},
                            {text: 'Annulées', dataIndex: 'annulees', width: 90, align: 'right'}
                        ]
                    }]
            }];
        me.callParent(arguments);
        me.on('afterrender', me.demarrer, me);
        me.on('tabchange', function (p, onglet) {
            if (onglet.getItemId() === 'ongletRapport' && !me.rapportCharge) {
                me.rapportCharge = true;
                me.chargerRapport();
            }
        });
    },

    /**
     * 15/12 : profil d'abord (droit des tâches, droit de voir tous les échanges) : sans le droit des tâches, seul
     * l'onglet « Messages » est montré (et le bandeau dit « Messages ») ; puis la cible demandée (data, ou allerA).
     */
    demarrer: function () {
        var me = this;
        Ext.Ajax.request({url: '../api/v1/messages-internes/profil', method: 'GET',
            callback: function (o, ok, rep) {
                if (me.isDestroyed) {
                    return;
                }
                var p = ok ? Ext.JSON.decode(rep.responseText, true) || {} : {};
                if (p.success !== true) {
                    me.recharger();
                    return;
                }
                me.profil = p;
                var messages = me.down('#ongletMessages');
                if (!p.tachesDroit) {
                    me.down('#ongletTaches').tab.hide();
                    me.down('#ongletRapport').tab.hide();
                    me.setActiveTab(messages);
                    var app = window.testextjs && testextjs.app && testextjs.app.getController('App');
                    var centre = app && app.getContentPanel ? app.getContentPanel() : null;
                    if (centre && centre.items.getAt(0) === me) {
                        centre.setTitle('Messages');
                        document.title = document.title.split(' - ')[0] + ' - Messages';
                    }
                } else if (!(me.data && me.data.tacheId)) {
                    me.recharger();
                }
                var cible = me.data || {};
                messages.demarrer(p, cible.onglet === 'messages' ? cible : null);
                me.allerA(cible, true);
            }});
    },

    /** Cible : {onglet: 'messages', avec} (fil d'un collègue) ou {tacheId} (tâche en attente, sélectionnée). */
    allerA: function (cible, auDemarrage) {
        var me = this, messages = me.down('#ongletMessages');
        cible = cible || {};
        if (!me.profil) {
            me.data = cible;
            return;
        }
        if (cible.onglet === 'messages' || !me.profil.tachesDroit) {
            /* toast ou enveloppe : ses propres messages, meme si l'on consultait les echanges d'un autre */
            if (cible.onglet === 'messages' && messages.profil && messages.de !== messages.profil.moi) {
                messages.revenirAMoi();
            }
            me.setActiveTab(messages);
            if (!auDemarrage) {
                messages.rafraichir();
                if (cible.avec) {
                    messages.ouvrirFil(cible.avec);
                }
            }
            return;
        }
        me.setActiveTab(me.down('#ongletTaches'));
        if (cible.tacheId) {
            me.down('#statut').setValue('EN_ATTENTE');
            me.down('#type').setValue('');
            me.down('#tDu').setValue(null);
            me.down('#tAu').setValue(new Date());
            var g = me.down('#grille'), s = g.getStore();
            s.on('load', function () {
                var r = s.findRecord('id', cible.tacheId, 0, false, true, true);
                delete s.getProxy().extraParams.chercher;
                if (r) {
                    g.getSelectionModel().select(r);
                    g.getView().focusRow(r);
                } else {
                    me.dire('Cette tâche n\'est plus en attente.', true);
                }
            }, me, {single: true});
            me.recharger(true, cible.tacheId);
        } else if (!auDemarrage) {
            me.recharger();
        }
    },

    /** Message dans la page (jamais de fenêtre) ; erreur en rouge. */
    dire: function (texte, erreur) {
        this.down('#message').update(texte ? '<span style="color:' + (erreur ? '#b91c1c' : '#15803d') + '">'
                + Ext.String.htmlEncode(texte) + '</span>' : '');
    },

    jour: function (champ) {
        var d = this.down(champ).getValue();
        return d ? Ext.Date.format(d, 'Y-m-d') : '';
    },

    /** Relit la page affichee, ou la premiere ; « chercher » : la page qui contient cette tache (choisie par le serveur). */
    recharger: function (premiere, chercher) {
        var me = this, s = me.down('#grille').getStore();
        s.getProxy().extraParams = {statut: me.down('#statut').getValue(), type: me.down('#type').getValue(),
            du: me.jour('#tDu'), au: me.jour('#tAu')};
        if (chercher) {
            s.getProxy().extraParams.chercher = chercher;
        }
        s.loadPage(premiere ? 1 : s.currentPage);
    },

    chargerRapport: function () {
        var me = this, s = me.down('#grilleRapport').getStore();
        s.getProxy().extraParams = {du: me.jour('#rDu'), au: me.jour('#rAu')};
        s.load();
    },

    /** Plan du 17/12, point 1 : taches en attente de la recherche, toutes pages (celles que « Vider » traite). */
    idsAVider: function () {
        /* sans les BL, qui se verifient un par un : corriges, ou gardes avec la coche */
        return this.aVider || [];
    },

    majVider: function () {
        var b = this.down('#btnVider');
        if (b) {
            b.setDisabled(this.idsAVider().length === 0);
        }
    },

    vider: function (ids) {
        var me = this, b = me.down('#btnVider');
        b.setDisabled(true);
        Ext.Ajax.request({
            url: '../api/v1/taches-internes/vider', method: 'POST', jsonData: {ids: ids},
            callback: function (o, succes, response) {
                var x = succes ? Ext.JSON.decode(response.responseText, true) || {} : {};
                if (x.success === true) {
                    me.dire(x.videes + ' tâche' + (x.videes > 1 ? 's' : '') + ' marquée' + (x.videes > 1 ? 's' : '') + ' comme faite'
                            + (x.videes > 1 ? 's' : '') + (x.videes < x.demandees ? ' (' + (x.demandees - x.videes)
                            + ' déjà traitée' + (x.demandees - x.videes > 1 ? 's' : '') + ' ou vente annulée)' : '') + '.');
                } else {
                    me.dire(x.message || 'Les tâches n\'ont pas pu être vidées.', true);
                }
                me.recharger();
                if (typeof prestigeTachesBadge === 'function') {
                    prestigeTachesBadge();
                }
            }
        });
    },

    /* la liste change ou un autre prix est choisi : la confirmation posee sur l'ancienne ligne ne doit pas rester */
    retirerConfirmation: function () {
        if (this.confirmation) {
            this.confirmation();
            this.confirmation = null;
        }
    },

    faite: function (r, reporterPrix, prixFiche) {
        var me = this, envoi = {reporterPrix: reporterPrix}, vu = r.get('prixFiche');
        /* le prix de la fiche lu sur le bouton : s'il a change entre-temps, le serveur ne fait rien et le dit */
        if ((prixFiche || reporterPrix) && vu !== null && vu !== undefined && vu !== '') {
            envoi.prixFicheVu = vu;
        }
        if (r.get('type') === 'BL_TVA') {
            envoi.tvaVue = r.get('tva');
        }
        Ext.Ajax.request({
            url: '../api/v1/taches-internes/' + encodeURIComponent(r.get('id')) + '/faite', method: 'POST',
            jsonData: envoi,
            callback: function (o, succes, response) {
                var x = succes ? Ext.JSON.decode(response.responseText, true) || {} : {};
                if (x.success === true) {
                    me.dire('Tâche faite : ' + (r.get('libelle') || '') + (x.prixReporte ? ' (prix reporté sur la fiche)'
                            : prixFiche ? ' (prix de la fiche article gardé)' : ''));
                } else {
                    me.dire(x.message || 'La tâche n\'a pas pu être traitée.', true);
                }
                me.recharger();
                if (typeof prestigeTachesBadge === 'function') {
                    prestigeTachesBadge();
                }
            }
        });
    }
});
