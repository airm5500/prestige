/* global Ext, PrestigeConfirmation */

/*
 * Interactions en local (decisions du 08/12/2026) : menu « Interactions » (SERVICE CLIENT, droit
 * P_INTERACTIONS_REGLES). La vente ne lit que ces couples, jamais un site internet.
 *  - Liste des couples a gauche (filtres, pagination au serveur), formulaire a droite : aucune fenetre ;
 *    « Enregistrer », « Relu », « Désactiver » et « Mettre à jour » se confirment dans le bouton.
 *  - Couples Mayité tires du texte : « à relire » ; ils s'affichent a la vente avec cette mention. Relu ou corrige ici,
 *    un couple n'est plus jamais modifie par la mise a jour Mayité.
 *  - Mise a jour Mayité : chaque semaine la nuit, ou par le bouton ; import d'un fichier de couples ou de classes.
 */
Ext.define('testextjs.view.serviceclient.InteractionsMedicaments', {
    extend: 'Ext.panel.Panel',
    xtype: 'interactionsmedicaments',
    cls: 'ci-gestion it-gestion',
    title: 'Interactions entre produits (base locale)',
    layout: {type: 'hbox', align: 'stretch'},
    minHeight: 560,
    bodyPadding: 6,
    URL: '../api/v1/interactions/',

    NIVEAUX: [[4, 'Contre-indication'], [3, 'Association déconseillée'], [2, 'Précaution d\'emploi'],
        [1, 'À prendre en compte']],
    TYPES: [['DCI', 'Substance (DCI)'], ['CLASSE', 'Classe']],
    SOURCES: [['', 'Toutes les sources'], ['MAYITE', 'Mayité'], ['FICHIER', 'Fichier'], ['OFFICINE', 'Officine'],
        ['DEPART', 'Liste de départ']],

    initComponent: function () {
        const me = this, enc = Ext.String.htmlEncode;
        me.couples = Ext.create('Ext.data.Store', {
            fields: ['id', 'typeA', 'libelleA', 'typeB', 'libelleB', {name: 'gravite', type: 'int'}, 'niveau',
                'analyse', 'conseil', 'source', 'extrait', {name: 'actif', type: 'boolean'},
                {name: 'aRelire', type: 'boolean'}, 'modifie'],
            pageSize: 50, remoteSort: false,
            proxy: {type: 'ajax', url: me.URL + 'couples', reader: {type: 'json', root: 'data', totalProperty: 'total'}},
            autoLoad: false
        });
        me.journalStore = Ext.create('Ext.data.Store', {
            fields: ['origine', 'declencheur', 'debut', 'fin', 'etat', 'lues', 'crees', 'modifiees', 'inchangees',
                'propositions', 'erreurs', 'message'],
            proxy: {type: 'ajax', url: me.URL + 'journal', reader: {type: 'json', root: 'data'}},
            autoLoad: false
        });
        const filtre = function () {
            me.charger();
        };
        me.items = [{
                xtype: 'gridpanel', itemId: 'itGrille', flex: 3, store: me.couples, margin: '0 6 0 0',
                viewConfig: {emptyText: 'Aucun couple.', deferEmptyText: false,
                    getRowClass: function (r) {
                        return r.get('actif') ? '' : 'ci-inactive';
                    }},
                dockedItems: [{xtype: 'toolbar', dock: 'top', items: [
                            {xtype: 'component', itemId: 'itEtat', html: ''}
                        ]}, {xtype: 'toolbar', dock: 'top', items: [
                            {xtype: 'textfield', itemId: 'itFiltre', rechercheSansSigne: true, emptyText: 'Chercher une substance ou une classe',
                                width: 230, enableKeyEvents: true, listeners: {change: {fn: filtre, buffer: 350}}},
                            {xtype: 'combo', itemId: 'itGravite', editable: false, width: 190, queryMode: 'local',
                                store: [[0, 'Tous les niveaux']].concat(me.NIVEAUX), value: 0,
                                listeners: {change: filtre}},
                            {xtype: 'combo', itemId: 'itRelire', editable: false, width: 120, queryMode: 'local',
                                store: [['', 'Relus ou non'], ['1', 'À relire'], ['0', 'Relus']], value: '',
                                listeners: {change: filtre}},
                            {xtype: 'combo', itemId: 'itSource', editable: false, width: 150, queryMode: 'local',
                                store: me.SOURCES, value: '', listeners: {change: filtre}},
                            {xtype: 'checkbox', itemId: 'itInactifs', boxLabel: 'Désactivés aussi', margin: '0 8',
                                listeners: {change: filtre}},
                            '->',
                            {xtype: 'button', text: 'Nouveau couple', itemId: 'itNouveau', handler: function () {
                                    me.editer(null);
                                }}
                        ]}],
                bbar: {xtype: 'pagingtoolbar', store: me.couples, displayInfo: true,
                    displayMsg: 'Couples {0} à {1} sur {2}', emptyMsg: 'Aucun couple'},
                columns: [
                    {text: 'Substance ou classe', dataIndex: 'libelleA', flex: 1.2, renderer: function (v, m, r) {
                            return '<b>' + enc(v) + '</b>' + (r.get('typeA') === 'CLASSE' ? ' <span class="ci-cat">classe</span>' : '');
                        }},
                    {text: 'avec', dataIndex: 'libelleB', flex: 1.2, renderer: function (v, m, r) {
                            return '<b>' + enc(v) + '</b>' + (r.get('typeB') === 'CLASSE' ? ' <span class="ci-cat">classe</span>' : '');
                        }},
                    {text: 'Niveau', dataIndex: 'gravite', width: 175, renderer: function (v, m, r) {
                            return '<span class="it-pastille g' + v + '">' + enc(r.get('niveau')) + '</span>'
                                    + (r.get('aRelire') ? ' <span class="ci-relire">à relire</span>' : '');
                        }},
                    {text: 'Conduite à tenir', dataIndex: 'conseil', flex: 2, renderer: function (v, m, r) {
                            const t = v || r.get('analyse') || '';
                            m.tdAttr = 'data-qtip="' + enc(enc(t)) + '"';
                            return enc(t);
                        }},
                    {text: 'Source', dataIndex: 'source', width: 90},
                    {text: 'Actif', dataIndex: 'actif', width: 55, align: 'center', renderer: function (v) {
                            return v ? 'Oui' : 'Non';
                        }}
                ],
                listeners: {
                    select: function (sm, r) {
                        me.editer(r);
                    }
                }
            }, {
                xtype: 'container', flex: 2, layout: {type: 'vbox', align: 'stretch'},
                items: [{
                        xtype: 'form', itemId: 'itForm', flex: 3, bodyPadding: 10, autoScroll: true, title: 'Nouveau couple',
                        defaults: {anchor: '100%', labelWidth: 120, labelAlign: 'right'},
                        items: [
                            {xtype: 'hiddenfield', name: 'id'},
                            {xtype: 'fieldcontainer', fieldLabel: 'Substance A', layout: 'hbox', items: [
                                    {xtype: 'combo', name: 'typeA', editable: false, width: 130, store: me.TYPES,
                                        queryMode: 'local', value: 'DCI', margin: '0 6 0 0'},
                                    {xtype: 'textfield', name: 'libelleA', flex: 1, allowBlank: false, maxLength: 120,
                                        emptyText: 'ex. Ibuprofène, AINS'}]},
                            {xtype: 'fieldcontainer', fieldLabel: 'avec B', layout: 'hbox', items: [
                                    {xtype: 'combo', name: 'typeB', editable: false, width: 130, store: me.TYPES,
                                        queryMode: 'local', value: 'DCI', margin: '0 6 0 0'},
                                    {xtype: 'textfield', name: 'libelleB', flex: 1, allowBlank: false, maxLength: 120,
                                        emptyText: 'ex. Warfarine, Anticoagulants oraux'}]},
                            {xtype: 'combo', name: 'gravite', fieldLabel: 'Niveau', editable: false, store: me.NIVEAUX,
                                queryMode: 'local', value: 3},
                            {xtype: 'textareafield', name: 'conseil', fieldLabel: 'Conduite à tenir', height: 55,
                                maxLength: 1000},
                            {xtype: 'textareafield', name: 'analyse', fieldLabel: 'Analyse', height: 55, maxLength: 1000},
                            {xtype: 'component', itemId: 'itOrigine', cls: 'ci-apercu', html: ''}
                        ],
                        dockedItems: [{xtype: 'toolbar', dock: 'bottom', items: [
                                    {xtype: 'button', text: 'Relu', itemId: 'itBtnRelu', hidden: true,
                                        tooltip: 'Le couple n\'est plus « à relire » ; Mayité ne le modifiera plus',
                                        handler: function (b) {
                                            PrestigeConfirmation.bouton(b, 'RELU ?', function () {
                                                me.marquer('relu', true);
                                            });
                                        }},
                                    '->',
                                    {xtype: 'button', text: 'Désactiver', itemId: 'itBtnActif', hidden: true, handler: function (b) {
                                            PrestigeConfirmation.bouton(b, b.itActif ? 'DÉSACTIVER ?' : 'ACTIVER ?', function () {
                                                me.marquer('actif', !b.itActif);
                                            });
                                        }},
                                    {xtype: 'button', text: 'Enregistrer', itemId: 'itBtnEnregistrer', handler: function (b) {
                                            if (!me.down('#itForm').getForm().isValid()) {
                                                me.message('Complétez les champs en rouge.', true);
                                                return;
                                            }
                                            PrestigeConfirmation.bouton(b, 'ENREGISTRER ?', function () {
                                                me.enregistrer(b);
                                            });
                                        }}
                                ]}]
                    }, {
                        xtype: 'gridpanel', itemId: 'itJournal', flex: 2, margin: '6 0 0 0', title: 'Mises à jour',
                        store: me.journalStore,
                        viewConfig: {emptyText: 'Aucune mise à jour.', deferEmptyText: false},
                        dockedItems: [{xtype: 'toolbar', dock: 'top', items: [
                                    {xtype: 'button', text: 'Mettre à jour maintenant (Mayité)', itemId: 'itBtnMaj',
                                        tooltip: 'Lit Mayité en tâche de fond ; la vente n\'attend jamais',
                                        handler: function (b) {
                                            PrestigeConfirmation.bouton(b, 'LANCER LA MISE À JOUR ?', function () {
                                                me.miseAJour(b);
                                            });
                                        }},
                                    {xtype: 'filefield', name: 'fichier', itemId: 'itFichier', buttonOnly: true, hideLabel: true,
                                        buttonText: 'Importer un fichier', listeners: {change: function (f, v) {
                                                if (v) {
                                                    me.importer();
                                                }
                                            }}},
                                    '->',
                                    {xtype: 'button', text: 'Actualiser', itemId: 'itBtnJournal', handler: function () {
                                            me.chargerJournal();
                                        }}
                                ]}],
                        columns: [
                            {text: 'Début', dataIndex: 'debut', width: 110},
                            {text: 'Origine', dataIndex: 'origine', width: 75},
                            {text: 'État', dataIndex: 'etat', width: 95},
                            {text: 'Lues', dataIndex: 'lues', width: 50, align: 'right'},
                            {text: 'Créés', dataIndex: 'crees', width: 50, align: 'right'},
                            {text: 'Modifiés', dataIndex: 'modifiees', width: 65, align: 'right'},
                            {text: 'DCI proposées', dataIndex: 'propositions', width: 95, align: 'right'},
                            {text: 'Message', dataIndex: 'message', flex: 1, renderer: function (v) {
                                    return enc(v || '');
                                }}
                        ]
                    }]
            }];
        me.callParent(arguments);
        me.on('afterrender', function () {
            me.charger();
            me.chargerJournal();
            me.chargerEtat();
        });
    },

    charger: function (garderId) {
        const me = this;
        me.couples.getProxy().extraParams = {
            texte: me.down('#itFiltre').getValue() || '',
            graviteMin: me.down('#itGravite').getValue() || 0,
            relire: me.down('#itRelire').getValue() || '',
            source: me.down('#itSource').getValue() || '',
            actif: me.down('#itInactifs').getValue() ? '' : '1'
        };
        me.couples.loadPage(1, {callback: function (recs, op, ok) {
                const r = op && op.response ? Ext.JSON.decode(op.response.responseText, true) : null;
                if (!ok || !r || !r.success) {
                    me.message((r && r.msg) || 'La liste des couples n\'a pas pu être lue.', true);
                    return;
                }
                if (garderId) {
                    const rec = me.couples.findRecord('id', garderId, 0, false, true, true);
                    if (rec) {
                        me.down('#itGrille').getSelectionModel().select(rec);
                    }
                }
            }});
    },
    chargerJournal: function () {
        this.journalStore.load();
        this.chargerEtat();
    },
    chargerEtat: function () {
        const me = this;
        Ext.Ajax.request({method: 'GET', url: me.URL + 'etat', success: function (rep) {
                const r = Ext.JSON.decode(rep.responseText, true) || {};
                if (!r.success || me.isDestroyed) {
                    return;
                }
                const jours = ['jamais', 'le lundi', 'le mardi', 'le mercredi', 'le jeudi', 'le vendredi', 'le samedi',
                    'le dimanche'];
                me.down('#itEtat').update('<span class="ci-mode' + (r.alerteVente ? '' : ' b') + '">'
                        + (r.alerteVente ? 'Alerte à la vente active' : 'Alerte à la vente coupée (KEY_INTERACTIONS_VENTE)')
                        + '</span> · ' + r.actifs + ' couples actifs dont ' + r.aRelire + ' à relire · '
                        + r.propositionsDci + ' DCI proposées (Gestion DCI) · Mayité : '
                        + (jours[parseInt(r.jourMaj, 10)] || 'jamais') + ' la nuit');
            }});
    },
    editer: function (r) {
        const me = this, f = me.down('#itForm'), form = f.getForm(), enc = Ext.String.htmlEncode;
        form.reset();
        me.down('#itOrigine').update('');
        const bA = me.down('#itBtnActif'), bR = me.down('#itBtnRelu');
        if (!r) {
            me.down('#itGrille').getSelectionModel().deselectAll(true);
            f.setTitle('Nouveau couple');
            bA.hide();
            bR.hide();
            return;
        }
        f.setTitle('Couple : ' + enc(r.get('libelleA')) + ' × ' + enc(r.get('libelleB')));
        form.setValues({id: r.get('id'), typeA: r.get('typeA'), libelleA: r.get('libelleA'), typeB: r.get('typeB'),
            libelleB: r.get('libelleB'), gravite: r.get('gravite'), conseil: r.get('conseil'),
            analyse: r.get('analyse')});
        me.down('#itOrigine').update('Source : ' + enc(r.get('source')) + (r.get('modifie') ? ' · ' + enc(r.get('modifie')) : '')
                + (r.get('extrait') ? '<br>Texte d\'origine : « ' + enc(r.get('extrait')) + ' »' : ''));
        bA.itActif = r.get('actif');
        bA.setText(r.get('actif') ? 'Désactiver' : 'Activer');
        bA.show();
        bR.setVisible(r.get('aRelire'));
    },
    enregistrer: function (b) {
        const me = this, v = me.down('#itForm').getForm().getValues();
        b.disable();
        Ext.Ajax.request({method: 'POST', url: me.URL + 'couples', headers: {'Content-Type': 'application/json'},
            params: Ext.JSON.encode({id: v.id || null, typeA: v.typeA, libelleA: v.libelleA, typeB: v.typeB,
                libelleB: v.libelleB, gravite: parseInt(v.gravite, 10), conseil: v.conseil, analyse: v.analyse}),
            success: function (rep) {
                b.enable();
                const r = Ext.JSON.decode(rep.responseText, true) || {};
                me.message(r.success ? 'Couple enregistré.' : (r.msg || 'Le couple n\'a pas été enregistré.'), !r.success);
                if (r.success) {
                    me.charger(r.id);
                    me.chargerEtat();
                }
            },
            failure: function (rep) {
                b.enable();
                me.message('Erreur ' + rep.status, true);
            }});
    },
    marquer: function (quoi, valeur) {
        const me = this, id = me.down('#itForm').getForm().getValues().id;
        Ext.Ajax.request({method: 'POST', url: me.URL + 'couples/' + encodeURIComponent(id) + '/' + quoi,
            headers: {'Content-Type': 'application/json'}, params: Ext.JSON.encode({valeur: valeur}),
            success: function (rep) {
                const r = Ext.JSON.decode(rep.responseText, true) || {};
                me.message(r.success ? 'Couple mis à jour.' : (r.msg || 'Échec.'), !r.success);
                me.charger(id);
                me.chargerEtat();
            }});
    },
    miseAJour: function (b) {
        const me = this;
        b.disable();
        Ext.Ajax.request({method: 'POST', url: me.URL + 'mise-a-jour', success: function (rep) {
                b.enable();
                const r = Ext.JSON.decode(rep.responseText, true) || {};
                me.message(r.success ? 'Mise à jour Mayité lancée en tâche de fond.' : (r.msg || 'Échec.'), !r.success);
                me.chargerJournal();
            }, failure: function (rep) {
                b.enable();
                me.message('Erreur ' + rep.status, true);
            }});
    },
    importer: function () {
        const me = this, champ = me.down('#itFichier'), dom = champ.fileInputEl && champ.fileInputEl.dom;
        const f = dom && dom.files && dom.files.length ? dom.files[0] : null;
        if (!f) {
            return;
        }
        const donnees = new FormData();
        donnees.append('fichier', f, f.name);
        const x = new XMLHttpRequest();
        x.open('POST', me.URL + 'import');
        x.onload = function () {
            me.setLoading(false);
            const o = Ext.JSON.decode(x.responseText, true) || {};
            me.message(o.success ? (o.lignes + ' lignes : ' + o.crees + ' créées, ' + o.modifiees + ' modifiées, '
                    + o.inchangees + ' inchangées, ' + o.erreurs + ' refusées.') : (o.msg || 'Fichier illisible.'), !o.success);
            me.charger();
            me.chargerJournal();
        };
        x.onerror = function () {
            me.setLoading(false);
            me.message('Le serveur ne répond pas.', true);
        };
        me.setLoading('Import du fichier...');
        x.send(donnees);
        champ.reset();
    },
    message: function (texte, erreur) {
        if (window.PrestigeToast) {
            PrestigeToast.afficher(texte, {niveau: erreur ? 'alerte' : 'info', titre: 'Interactions'});
        } else if (Ext.toast) {
            Ext.toast(texte);
        }
    }
});
