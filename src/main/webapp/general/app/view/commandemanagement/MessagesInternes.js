/* global Ext, PrestigeConfirmation, prestigeMessagesBadge */

/*
 * 15/12 : onglet « Messages » de « Tâches en attente » (aussi ouvert par l'icone enveloppe de l'en-tete et par un clic
 * sur un toast). Messages entre collegues :
 *  - « Nouveau message » : destinataire choisi dans une liste avec recherche par nom (collegue ou groupe), texte,
 *    « Envoyer » confirme dans le bouton (aucune fenetre) ;
 *  - a gauche, les collegues avec qui on a echange (non lus en gras) ; au centre, le fil (lu / non lu) et la reponse ;
 *  - « Groupes » : creer, modifier ou supprimer un groupe d'utilisateurs (ex. « Caisse ») ;
 *  - le pharmacien, l'administrateur et le super administrateur choisissent « Échanges de » pour lire ceux de tout le
 *    monde (lecture seule : rien n'est marque lu).
 * Les toasts sont poses par resources/js/toasts-internes.js. Messages de l'ecran dans la page, jamais de fenetre.
 */
Ext.define('testextjs.view.commandemanagement.MessagesInternes', {
    extend: 'Ext.panel.Panel',
    xtype: 'messagesinternes',
    layout: 'border',
    border: false,

    /** profil : {moi, nom, voitTout} (fourni par « Tâches en attente » ou lu ici). */
    profil: null,
    /** utilisateur dont on lit les echanges (moi par defaut). */
    de: null,
    /** collegue du fil affiche. */
    avec: null,

    initComponent: function () {
        var me = this;
        var api = '../api/v1/messages-internes/';
        var lecteur = {type: 'json', root: 'data', totalProperty: 'total'};
        var conversations = Ext.create('Ext.data.Store', {
            fields: ['avec', 'nom', 'dernier', {name: 'total', type: 'int'}, {name: 'nonLus', type: 'int'}],
            proxy: {type: 'ajax', url: api + 'conversations', reader: lecteur}, autoLoad: false
        });
        var fil = Ext.create('Ext.data.Store', {
            fields: ['id', 'expediteur', 'destinataire', 'de', 'a', 'groupe', 'texte', 'creeLe', 'luLe',
                {name: 'lu', type: 'boolean'}, 'sens'],
            proxy: {type: 'ajax', url: api + 'fil', reader: lecteur}, autoLoad: false
        });
        var destinataires = Ext.create('Ext.data.Store', {
            fields: ['cle', 'nom', 'type', 'membres'],
            proxy: {type: 'ajax', url: api + 'destinataires', reader: lecteur}, autoLoad: false
        });
        var groupes = Ext.create('Ext.data.Store', {
            fields: ['id', 'nom', 'creePar', 'createur', 'creeLe', 'membres', 'noms'],
            proxy: {type: 'ajax', url: api + 'groupes', reader: lecteur}, autoLoad: false
        });
        var membres = Ext.create('Ext.data.Store', {
            fields: ['id', 'nom'],
            proxy: {type: 'ajax', url: api + 'utilisateurs', reader: lecteur}, autoLoad: false
        });
        var gens = Ext.create('Ext.data.Store', {
            fields: ['id', 'nom'],
            proxy: {type: 'ajax', url: api + 'utilisateurs', reader: lecteur}, autoLoad: false
        });
        var court = function (d) {
            var m = /^(\d{4})-(\d{2})-(\d{2}) (\d{2}):(\d{2})/.exec(d || '');
            return m ? m[3] + '/' + m[2] + ' ' + m[4] + ':' + m[5] : '';
        };
        me.court = court;

        me.dockedItems = [{
                xtype: 'toolbar', dock: 'top', itemId: 'barreMessages', items: [
                    {xtype: 'button', itemId: 'btnNouveau', text: 'Nouveau message', iconCls: 'fa fa-pencil',
                        handler: function () {
                            me.nouveau();
                        }},
                    {xtype: 'button', itemId: 'btnGroupes', text: 'Groupes', iconCls: 'fa fa-users',
                        handler: function () {
                            me.montrerGroupes();
                        }},
                    {xtype: 'combobox', itemId: 'echangesDe', fieldLabel: 'Échanges de', labelWidth: 78, width: 300,
                        hidden: true, store: gens, queryMode: 'local', displayField: 'nom', valueField: 'id',
                        anyMatch: true, typeAhead: false, forceSelection: true, editable: true,
                        /* noms encodes : un nom ne s'interprete jamais comme du HTML */
                        listConfig: {getInnerTpl: function () {
                                return '{nom:htmlEncode}';
                            }},
                        listeners: {select: function (c, r) {
                                me.changerDe(r[0] ? r[0].get('id') : null);
                            }}},
                    '->',
                    {xtype: 'component', itemId: 'etatMessages', html: ''}
                ]}];
        me.items = [{
                region: 'west', xtype: 'grid', itemId: 'conversations', width: 310, split: true, store: conversations,
                title: 'Collègues', emptyText: 'Aucun échange.',
                columns: [
                    {text: 'Collègue', dataIndex: 'nom', flex: 1, renderer: function (v, m, r) {
                            var t = Ext.String.htmlEncode(v || '');
                            return r.get('nonLus') > 0 ? '<b>' + t + '</b>' : t;
                        }},
                    {text: 'Dernier', dataIndex: 'dernier', width: 84, renderer: court},
                    {text: 'Non lus', dataIndex: 'nonLus', width: 74, align: 'center', renderer: function (v) {
                            return v > 0 ? '<span class="msg-non-lus">' + v + '</span>' : '';
                        }}
                ],
                listeners: {select: function (sm, r) {
                        me.ouvrirFil(r.get('avec'));
                    }}
            }, {
                region: 'center', xtype: 'panel', itemId: 'zone', layout: 'card', border: false,
                items: [{
                        itemId: 'carteVide', border: false, bodyPadding: 16,
                        html: '<div class="msg-vide">Choisissez un collègue à gauche, ou écrivez un nouveau message.</div>'
                    }, {
                        itemId: 'carteFil', border: false, layout: {type: 'vbox', align: 'stretch'},
                        items: [{xtype: 'component', itemId: 'filTitre', cls: 'msg-fil-titre', html: ''}, {
                                xtype: 'grid', itemId: 'fil', flex: 1, store: fil, emptyText: 'Aucun message.',
                                disableSelection: true,
                                viewConfig: {getRowClass: function (r) {
                                        return r.get('sens') === 'envoye' ? 'msg-envoye' : (r.get('lu') ? 'msg-recu' : 'msg-recu msg-non-lu');
                                    }},
                                columns: [
                                    {text: 'Date', dataIndex: 'creeLe', width: 90, renderer: court},
                                    {text: 'De', dataIndex: 'de', width: 150, renderer: function (v, m, r) {
                                            return Ext.String.htmlEncode(v || '') + (r.get('groupe')
                                                    ? '<br><span class="msg-groupe">groupe ' + Ext.String.htmlEncode(r.get('groupe')) + '</span>' : '');
                                        }},
                                    {text: 'Message', dataIndex: 'texte', flex: 1, minWidth: 200, renderer: function (v, m) {
                                            m.tdAttr = 'style="white-space:pre-wrap;overflow-wrap:anywhere"';
                                            return Ext.String.htmlEncode(v || '');
                                        }},
                                    {text: 'État', dataIndex: 'lu', width: 120, renderer: function (v, m, r) {
                                            return v ? 'Lu le ' + court(r.get('luLe')) : '<b>Non lu</b>';
                                        }}
                                ]
                            }],
                        dockedItems: [{xtype: 'toolbar', dock: 'bottom', itemId: 'barreReponse', items: [
                                    {xtype: 'textareafield', itemId: 'reponse', flex: 1, height: 54, maxLength: 1000,
                                        enforceMaxLength: true, emptyText: 'Votre réponse…'},
                                    {xtype: 'button', itemId: 'btnRepondre', text: 'Envoyer', iconCls: 'fa fa-paper-plane',
                                        handler: function (b) {
                                            me.repondre(b);
                                        }}
                                ]}]
                    }, {
                        itemId: 'carteNouveau', border: false, bodyPadding: 12, autoScroll: true,
                        layout: {type: 'vbox', align: 'stretch'},
                        items: [{xtype: 'component', cls: 'msg-fil-titre', html: 'Nouveau message'}, {
                                xtype: 'combobox', itemId: 'destinataire', fieldLabel: 'À', labelWidth: 30, maxWidth: 520,
                                store: destinataires, queryMode: 'remote', queryParam: 'query', minChars: 1,
                                displayField: 'nom', valueField: 'cle', forceSelection: true, typeAhead: false,
                                hideTrigger: false, queryDelay: 250, emptyText: 'Nom du collègue ou du groupe…',
                                listConfig: {getInnerTpl: function () {
                                        return '<tpl if="type == \'groupe\'"><i class="fa fa-users"></i> {nom:htmlEncode}'
                                                + ' <span style="color:#64748b">({membres} membre<tpl if="membres &gt; 1">s</tpl>)</span>'
                                                + '<tpl else><i class="fa fa-user"></i> {nom:htmlEncode}</tpl>';
                                    }}
                            }, {
                                xtype: 'textareafield', itemId: 'texteNouveau', fieldLabel: 'Message', labelWidth: 30,
                                labelAlign: 'top', height: 130, maxWidth: 720, maxLength: 1000, enforceMaxLength: true
                            }, {
                                xtype: 'container', layout: 'hbox', margin: '6 0 0 0', items: [
                                    {xtype: 'button', itemId: 'btnEnvoyer', text: 'Envoyer', iconCls: 'fa fa-paper-plane',
                                        handler: function (b) {
                                            me.envoyerNouveau(b);
                                        }},
                                    {xtype: 'button', itemId: 'btnAnnulerNouveau', text: 'Annuler', margin: '0 0 0 8',
                                        handler: function () {
                                            me.retourFil();
                                        }}
                                ]}]
                    }, {
                        itemId: 'carteGroupes', border: false, layout: {type: 'hbox', align: 'stretch'},
                        items: [{
                                xtype: 'grid', itemId: 'grilleGroupes', flex: 1, store: groupes, title: 'Groupes',
                                emptyText: 'Aucun groupe.',
                                columns: [
                                    {text: 'Nom', dataIndex: 'nom', width: 150, renderer: Ext.String.htmlEncode},
                                    {text: 'Membres', dataIndex: 'noms', flex: 1, renderer: function (v, m) {
                                            m.tdAttr = 'style="white-space:normal"';
                                            return Ext.String.htmlEncode(v || '');
                                        }},
                                    {text: 'Créé par', dataIndex: 'createur', width: 120, renderer: Ext.String.htmlEncode},
                                    {xtype: 'actioncolumn', width: 56, align: 'center', sortable: false, menuDisabled: true,
                                        items: [{iconCls: 'act-ico act-modifier', tooltip: 'Modifier le groupe',
                                                handler: function (g, i) {
                                                    me.editerGroupe(g.getStore().getAt(i));
                                                }}, {iconCls: 'act-ico act-supprimer', tooltip: 'Supprimer le groupe',
                                                handler: function (g, i, c, item, e) {
                                                    var r = g.getStore().getAt(i);
                                                    PrestigeConfirmation.icone(e.getTarget(), 'Confirmer ?', function () {
                                                        me.supprimerGroupe(r);
                                                    });
                                                }}]}
                                ]
                            }, {
                                xtype: 'panel', itemId: 'formGroupe', width: 330, title: 'Nouveau groupe', bodyPadding: 8,
                                layout: {type: 'vbox', align: 'stretch'}, margin: '0 0 0 6',
                                items: [
                                    {xtype: 'textfield', itemId: 'nomGroupe', fieldLabel: 'Nom', labelWidth: 40, maxLength: 80,
                                        enforceMaxLength: true, emptyText: 'ex. Caisse'},
                                    {xtype: 'textfield', itemId: 'filtreMembres', fieldLabel: 'Chercher', labelWidth: 56,
                                        emptyText: 'Nom d\'un collègue…', listeners: {change: function (c, v) {
                                                me.filtrerMembres(v);
                                            }}},
                                    {xtype: 'grid', itemId: 'membresGroupe', flex: 1, store: membres,
                                        selModel: {selType: 'checkboxmodel', mode: 'SIMPLE', checkOnly: false},
                                        columns: [{text: 'Membres', dataIndex: 'nom', flex: 1, renderer: Ext.String.htmlEncode}]}
                                ],
                                dockedItems: [{xtype: 'toolbar', dock: 'bottom', items: [
                                            {xtype: 'button', itemId: 'btnEnregistrerGroupe', text: 'Enregistrer le groupe',
                                                iconCls: 'fa fa-save', handler: function (b) {
                                                    me.enregistrerGroupe(b);
                                                }},
                                            {xtype: 'button', itemId: 'btnNouveauGroupe', text: 'Nouveau groupe',
                                                handler: function () {
                                                    me.editerGroupe(null);
                                                }}
                                        ]}]
                            }]
                    }]
            }];
        me.callParent(arguments);
        me.membresCoches = {};
        me.down('#membresGroupe').getSelectionModel().on({
            select: function (sm, r) {
                me.membresCoches[r.get('id')] = true;
            },
            deselect: function (sm, r) {
                if (!me.filtreEnCours) {
                    delete me.membresCoches[r.get('id')];
                }
            }
        });
        me.down('#fil').getStore().on('load', me.apresFil, me);
        me.down('#conversations').getStore().on('load', function (s) {
            var n = 0;
            s.each(function (r) {
                n += r.get('nonLus');
            });
            me.fireEvent('nonlus', me, n);
        });
    },

    /** Messages de l'ecran, dans la barre (vert, ou rouge pour une erreur). */
    dire: function (texte, erreur) {
        var c = this.down('#etatMessages');
        if (c) {
            c.update(texte ? '<span class="msg-etat" style="color:' + (erreur ? '#b91c1c' : '#15803d') + '">'
                    + Ext.String.htmlEncode(texte) + '</span>' : '');
        }
    },

    /** Fil affiche de nouveau sous les yeux (onglet active, page au premier plan) : ses messages recus passent lus. */
    revoirFil: function () {
        var me = this;
        if (me.profil && !me.isDestroyed && me.avec && me.de === me.profil.moi && me.isVisible(true) && !document.hidden
                && me.down('#zone').getLayout().getActiveItem().getItemId() === 'carteFil') {
            me.chargerFil();
        }
    },

    /** Demarrage avec le profil (moi, voitTout) ; cible facultative {avec}. */
    demarrer: function (profil, cible) {
        var me = this;
        me.profil = profil;
        me.de = profil.moi;
        if (!me.surVisibilite) {
            me.surVisibilite = function () {
                me.revoirFil();
            };
            document.addEventListener('visibilitychange', me.surVisibilite);
            me.on('activate', me.revoirFil, me);
            me.on('destroy', function () {
                document.removeEventListener('visibilitychange', me.surVisibilite);
            });
        }
        if (profil.voitTout) {
            var c = me.down('#echangesDe');
            c.show();
            c.getStore().load({callback: function () {
                    c.setValue(profil.moi);
                }});
        }
        me.chargerConversations(function () {
            if (cible && cible.avec) {
                me.ouvrirFil(cible.avec);
            }
        });
    },

    chargerConversations: function (apres) {
        var me = this, g = me.down('#conversations'), s = g.getStore();
        s.getProxy().extraParams = {de: me.de === me.profil.moi ? '' : me.de};
        s.load({callback: function () {
                if (me.avec) {
                    var r = s.findRecord('avec', me.avec, 0, false, true, true);
                    if (r) {
                        g.getSelectionModel().select(r, false, true);
                    }
                }
                if (apres) {
                    apres();
                }
            }});
    },

    /** Appele par les toasts : un nouveau message est arrive. */
    rafraichir: function () {
        var me = this;
        if (!me.profil || me.isDestroyed) {
            return;
        }
        me.chargerConversations();
        if (me.avec && me.down('#zone').getLayout().getActiveItem().getItemId() === 'carteFil') {
            me.chargerFil();
        }
    },

    /** Retour a ses propres echanges (la liste « Echanges de » peut etre filtree par la frappe : filtre retire). */
    revenirAMoi: function () {
        var me = this, c = me.down('#echangesDe');
        if (!me.profil) {
            return;
        }
        if (c.getStore().isFiltered()) {
            c.getStore().clearFilter();
        }
        c.setValue(me.profil.moi);
        me.changerDe(me.profil.moi);
    },

    changerDe: function (de) {
        var me = this;
        me.de = de || me.profil.moi;
        me.avec = null;
        me.down('#zone').getLayout().setActiveItem(me.down('#carteVide'));
        me.chargerConversations();
    },

    ouvrirFil: function (avec) {
        var me = this;
        if (!avec) {
            return;
        }
        me.avec = avec;
        var g = me.down('#conversations'), r = g.getStore().findRecord('avec', avec, 0, false, true, true);
        if (r && !g.getSelectionModel().isSelected(r)) {
            g.getSelectionModel().select(r, false, true);
        }
        me.down('#zone').getLayout().setActiveItem(me.down('#carteFil'));
        me.down('#barreReponse').setVisible(me.de === me.profil.moi);
        me.chargerFil();
    },

    chargerFil: function () {
        var me = this, s = me.down('#fil').getStore();
        s.getProxy().extraParams = {avec: me.avec, de: me.de === me.profil.moi ? '' : me.de};
        s.load();
    },

    /** Fil charge : titre, defilement en bas, messages recus marques lus (seulement pour ses propres echanges). */
    apresFil: function (s) {
        var me = this, brut = s.getProxy().getReader().rawData || {};
        if (brut.success === false) {
            me.dire(brut.message || 'Lecture refusée.', true);
            return;
        }
        /* reponse d'un fil qui n'est plus celui demande (clics rapides, reponse lente) : on relit le bon fil */
        if (brut.avec !== undefined && (brut.avec !== me.avec || brut.de !== me.de)) {
            if (me.avec && me.down('#zone').getLayout().getActiveItem().getItemId() === 'carteFil') {
                me.chargerFil();
            }
            return;
        }
        var titre = me.de === me.profil.moi ? 'Échanges avec ' + (brut.nomAvec || '')
                : 'Échanges de ' + (brut.nomDe || '') + ' avec ' + (brut.nomAvec || '') + ' (lecture seule)';
        me.down('#filTitre').update(Ext.String.htmlEncode(titre));
        var v = me.down('#fil').getView();
        Ext.defer(function () {
            if (v.rendered && v.getEl()) {
                v.getEl().dom.scrollTop = v.getEl().dom.scrollHeight;
            }
        }, 50);
        if (me.de !== me.profil.moi) {
            return;
        }
        /* lu seulement sous les yeux : onglet « Messages » affiche et page au premier plan (sinon a son retour) */
        if (!me.isVisible(true) || document.hidden) {
            return;
        }
        var ids = [], avec = me.avec;
        s.each(function (r) {
            if (r.get('sens') === 'recu' && !r.get('lu')) {
                ids.push(r.get('id'));
            }
        });
        if (ids.length > 0) {
            /* seuls les messages affiches passent lus (un message arrive entre-temps reste non lu) */
            Ext.Ajax.request({url: '../api/v1/messages-internes/lus', method: 'POST', jsonData: {avec: avec, ids: ids},
                callback: function (o, ok, rep) {
                    var x = ok ? Ext.JSON.decode(rep.responseText, true) || {} : {};
                    if (typeof prestigeMessagesBadge === 'function' && x.nonLus !== undefined) {
                        prestigeMessagesBadge(x.nonLus);
                    }
                    if (me.isDestroyed) {
                        return;
                    }
                    /* le fil est relu : l'ecran montre « Lu le » comme la base (sinon il restait sur « Non lu ») */
                    if (x.success === true && me.avec === avec) {
                        me.chargerFil();
                    }
                    /* compteurs relus en base (un message arrive entre-temps reste compte) */
                    me.chargerConversations(function () {
                        me.fireEvent('nonlus', me, me.totalNonLus());
                    });
                }});
        }
    },

    totalNonLus: function () {
        var n = 0;
        this.down('#conversations').getStore().each(function (r) {
            n += r.get('nonLus');
        });
        return n;
    },

    retourFil: function () {
        var me = this;
        me.down('#zone').getLayout().setActiveItem(me.down(me.avec ? '#carteFil' : '#carteVide'));
    },

    nouveau: function () {
        var me = this;
        if (me.de !== me.profil.moi) {
            me.revenirAMoi();
        }
        me.down('#zone').getLayout().setActiveItem(me.down('#carteNouveau'));
        me.down('#destinataire').focus(false, 100);
    },

    /** Envoi d'un texte a une clef (u:id ou g:id), confirme dans le bouton. */
    envoyer: function (b, cle, champ, apres) {
        var me = this, texte = Ext.String.trim(champ.getValue() || '');
        if (!cle) {
            me.dire('Choisissez un destinataire dans la liste.', true);
            return;
        }
        if (!texte) {
            me.dire('Le message est vide : rien n\'est envoyé.', true);
            return;
        }
        PrestigeConfirmation.bouton(b, 'Confirmer l\'envoi ?', function () {
            b.disable();
            Ext.Ajax.request({url: '../api/v1/messages-internes/envoyer', method: 'POST',
                jsonData: {destinataire: cle, texte: texte},
                callback: function (o, ok, rep) {
                    b.enable();
                    var x = ok ? Ext.JSON.decode(rep.responseText, true) || {} : {};
                    if (x.success !== true) {
                        me.dire(x.message || 'Le message n\'a pas été envoyé.', true);
                        return;
                    }
                    champ.setValue('');
                    apres(x);
                }});
        });
    },

    envoyerNouveau: function (b) {
        var me = this, combo = me.down('#destinataire'), cle = combo.getValue(), r = combo.findRecordByValue(cle);
        me.envoyer(b, r ? cle : null, me.down('#texteNouveau'), function (x) {
            var nom = r ? r.get('nom') : '';
            me.dire(x.groupe ? 'Message envoyé au groupe ' + x.groupe + ' (' + x.destinataires + ' destinataire'
                    + (x.destinataires > 1 ? 's' : '') + ').' : 'Message envoyé à ' + nom + '.');
            combo.clearValue();
            if (!x.groupe) {
                me.avec = cle.substring(2);
                me.chargerConversations(function () {
                    me.ouvrirFil(cle.substring(2));
                });
            } else {
                me.chargerConversations();
                me.retourFil();
            }
        });
    },

    repondre: function (b) {
        var me = this;
        me.envoyer(b, me.avec ? 'u:' + me.avec : null, me.down('#reponse'), function () {
            me.dire('Réponse envoyée.');
            me.chargerFil();
            me.chargerConversations();
        });
    },

    /* ---------------------------------------------------------------- groupes */

    montrerGroupes: function () {
        var me = this;
        me.down('#zone').getLayout().setActiveItem(me.down('#carteGroupes'));
        me.down('#grilleGroupes').getStore().load();
        me.editerGroupe(null);
    },

    editerGroupe: function (r) {
        var me = this, grille = me.down('#membresGroupe');
        me.groupeId = r ? r.get('id') : '';
        me.down('#formGroupe').setTitle(r ? 'Modifier le groupe' : 'Nouveau groupe');
        me.down('#nomGroupe').setValue(r ? r.get('nom') : '');
        me.membresCoches = {};
        Ext.each(r ? r.get('membres') : [], function (id) {
            me.membresCoches[id] = true;
        });
        me.down('#filtreMembres').setValue('');
        grille.getStore().clearFilter(true);
        grille.getStore().load({callback: function () {
                me.recocher();
            }});
    },

    recocher: function () {
        var me = this, sm = me.down('#membresGroupe').getSelectionModel(), s = me.down('#membresGroupe').getStore(), a = [];
        s.each(function (x) {
            if (me.membresCoches[x.get('id')]) {
                a.push(x);
            }
        });
        me.filtreEnCours = true;
        sm.deselectAll(true);
        sm.select(a, false, true);
        me.filtreEnCours = false;
    },

    filtrerMembres: function (v) {
        var me = this, s = me.down('#membresGroupe').getStore(), t = String(v || '').toLowerCase();
        me.filtreEnCours = true;
        if (t) {
            s.clearFilter(true);
            s.filterBy(function (r) {
                return String(r.get('nom') || '').toLowerCase().indexOf(t) >= 0;
            });
        } else {
            s.clearFilter();
        }
        me.filtreEnCours = false;
        me.recocher();
    },

    enregistrerGroupe: function (b) {
        var me = this, ids = Ext.Object.getKeys(me.membresCoches), nom = Ext.String.trim(me.down('#nomGroupe').getValue() || '');
        if (!nom) {
            me.dire('Donnez un nom au groupe.', true);
            return;
        }
        if (!ids.length) {
            me.dire('Choisissez au moins un membre.', true);
            return;
        }
        PrestigeConfirmation.bouton(b, 'Confirmer ?', function () {
            Ext.Ajax.request({url: '../api/v1/messages-internes/groupes', method: 'POST',
                jsonData: {id: me.groupeId || '', nom: nom, membres: ids},
                callback: function (o, ok, rep) {
                    var x = ok ? Ext.JSON.decode(rep.responseText, true) || {} : {};
                    if (x.success !== true) {
                        me.dire(x.message || 'Le groupe n\'a pas été enregistré.', true);
                        return;
                    }
                    me.dire('Groupe « ' + nom + ' » enregistré (' + x.membres + ' membre' + (x.membres > 1 ? 's' : '') + ').');
                    me.down('#grilleGroupes').getStore().load();
                    me.editerGroupe(null);
                }});
        });
    },

    supprimerGroupe: function (r) {
        var me = this;
        Ext.Ajax.request({url: '../api/v1/messages-internes/groupes/' + encodeURIComponent(r.get('id')) + '/supprimer',
            method: 'POST', callback: function (o, ok, rep) {
                var x = ok ? Ext.JSON.decode(rep.responseText, true) || {} : {};
                if (x.success !== true) {
                    me.dire(x.message || 'Le groupe n\'a pas été supprimé.', true);
                    return;
                }
                me.dire('Groupe « ' + r.get('nom') + ' » supprimé.');
                me.down('#grilleGroupes').getStore().load();
                me.editerGroupe(null);
            }});
    }
});
