/* global Ext, PrestigeToast, PrestigeConfirmation */

/*
 * Demande du 28/12, point 4 : noter les produits manquants chez un grossiste. On choisit le grossiste ; s'il a deja une
 * liste, on la continue ou on en cree une autre ; puis on ajoute les produits l'un apres l'autre, le contenu de la liste
 * reste sous les yeux. Chaque ajout est enregistre aussitot : fermer la fenetre ne perd rien.
 */
Ext.define('testextjs.view.pharmaml.SaisieRupture', {
    extend: 'Ext.window.Window',
    xtype: 'saisierupture',
    itemId: 'saisieRupture',
    title: 'Saisir une rupture chez un grossiste',
    modal: true,
    constrain: true,
    maximizable: true,
    layout: {type: 'vbox', align: 'stretch'},
    /** Liste en cours ; null : la liste sera creee avec son premier produit. */
    liste: null,

    initComponent: function () {
        var me = this, auj = Ext.Date.clearTime(new Date()), code = Ext.String.htmlEncode, nombre = function (v) {
            return Ext.util.Format.number(v, '0,000').replace(/[.,]/g, ' ');
        };
        me.width = Math.min(980, Ext.Element.getViewportWidth() - 40);
        me.height = Math.min(560, Ext.Element.getViewportHeight() - 40);
        me.addEvents('ruptureModifiee');
        var produits = Ext.create('Ext.data.Store', {
            fields: ['lgFAMILLEID', 'strNAME', 'intCIP'], pageSize: 20, autoLoad: false,
            proxy: {type: 'ajax', url: '../api/v1/vente/search', reader: {type: 'json', root: 'data', totalProperty: 'total'}}
        });
        var grossistes = Ext.create('Ext.data.Store', {
            fields: ['id', 'libelle'], pageSize: 999, autoLoad: false,
            proxy: {type: 'ajax', url: '../api/v1/common/grossiste', reader: {type: 'json', root: 'data', totalProperty: 'total'}}
        });
        me.lignes = Ext.create('Ext.data.Store', {
            fields: ['id', 'produitId', 'cip', 'produit', {name: 'quantite', type: 'int'}, {name: 'prixAchat', type: 'int'},
                {name: 'montant', type: 'int'}, 'commentaire']
        });
        me.listes = Ext.create('Ext.data.Store', {
            fields: ['id', 'reference', 'date', {name: 'produits', type: 'int'}, {name: 'texte', convert: function (v, r) {
                        var n = r.get('produits');
                        return r.get('reference') + ' du ' + String(r.get('date')).split('-').reverse().join('/') + ' (' + n + ' produit' + (n > 1 ? 's' : '') + ')';
                    }}]
        });
        Ext.apply(me, {
            items: [{
                    xtype: 'form', itemId: 'srEntete', border: false, bodyPadding: '10 12 4 12', layout: {type: 'hbox', align: 'bottom'},
                    defaults: {labelAlign: 'top', margin: '0 10 0 0', msgTarget: 'side'},
                    items: [
                        {xtype: 'combobox', itemId: 'srGrossiste', fieldLabel: 'Grossiste', width: 260, store: grossistes, valueField: 'id', displayField: 'libelle',
                            queryMode: 'remote', minChars: 2, forceSelection: true, allowBlank: false, emptyText: 'Choisir le grossiste',
                            listeners: {select: function (c) {
                                    me.choisirGrossiste(c.getValue());
                                }}},
                        {xtype: 'datefield', itemId: 'srDate', fieldLabel: 'Date de la liste', width: 125, format: 'd/m/Y', value: auj, maxValue: auj, allowBlank: false, disabled: true},
                        {xtype: 'component', itemId: 'srEtat', flex: 1, margin: '0 0 4 0', html: 'Choisissez d\'abord le grossiste.'}
                    ]
                }, {
                    /* le grossiste a deja une liste : question dans la fenetre, sans seconde fenetre */
                    xtype: 'container', itemId: 'srChoix', hidden: true, margin: '6 12 6 12', padding: '8 10', style: 'background:#eef4fb;border:1px solid #c9d8ea;border-radius:6px',
                    layout: {type: 'hbox', align: 'middle'},
                    items: [
                        {xtype: 'component', html: 'Ce grossiste a déjà une liste :', margin: '0 8 0 0'},
                        {xtype: 'combobox', itemId: 'srListe', flex: 1, store: me.listes, valueField: 'id', displayField: 'texte', queryMode: 'local', editable: false},
                        {xtype: 'button', itemId: 'srContinuer', text: 'Continuer cette liste', cls: 'fen-btn-principal', margin: '0 8 0 10', handler: function () {
                                me.continuer(me.down('#srListe').getValue());
                            }},
                        {xtype: 'button', itemId: 'srNouvelle', text: 'Créer une nouvelle liste', handler: function () {
                                me.nouvelle();
                            }}
                    ]
                }, {
                    xtype: 'form', itemId: 'srLigne', border: false, bodyPadding: '4 12 8 12', disabled: true, layout: {type: 'hbox', align: 'bottom'},
                    defaults: {labelAlign: 'top', margin: '0 10 0 0', msgTarget: 'side'},
                    items: [
                        {xtype: 'combobox', itemId: 'srProduit', fieldLabel: 'Produit (CIP ou nom)', flex: 2, minWidth: 220, store: produits, valueField: 'lgFAMILLEID', displayField: 'strNAME',
                            queryMode: 'remote', queryParam: 'query', minChars: 3, forceSelection: true, hideTrigger: true, allowBlank: false, emptyText: 'Taper le code ou le nom',
                            /* le champ se vide apres chaque ajout : pas de rouge avant le prochain « Ajouter » */
                            validateOnChange: false, validateOnBlur: false,
                            listConfig: {minWidth: 420, getInnerTpl: function () {
                                    return '<b>{intCIP}</b> {strNAME:htmlEncode}';
                                }},
                            listeners: {select: function (c) {
                                    me.proposer(c.getValue());
                                    me.down('#srQuantite').focus(true, 50);
                                }}},
                        {xtype: 'numberfield', itemId: 'srQuantite', fieldLabel: 'Quantité', width: 80, minValue: 1, maxValue: 99999, allowDecimals: false, value: 1, hideTrigger: true, allowBlank: false,
                            enableKeyEvents: true,
                            listeners: {change: function (c) {
                                    c.changements = (c.changements || 0) + 1;
                                }, specialkey: function (c, e) {
                                    if (e.getKey() === e.ENTER) {
                                        me.ajouter();
                                    }
                                }}},
                        {xtype: 'textfield', itemId: 'srCommentaire', fieldLabel: 'Commentaire', flex: 2, minWidth: 160, maxLength: 255, enforceMaxLength: true, enableKeyEvents: true,
                            listeners: {specialkey: function (c, e) {
                                    if (e.getKey() === e.ENTER) {
                                        me.ajouter();
                                    }
                                }}},
                        {xtype: 'button', itemId: 'srEnregistrer', text: 'Ajouter', cls: 'fen-btn-principal', margin: 0, width: 90, handler: function () {
                                me.ajouter();
                            }}
                    ]
                }, {
                    xtype: 'gridpanel', itemId: 'srLignes', flex: 1, minHeight: 120, margin: '0 12 8 12', store: me.lignes, columnLines: true,
                    viewConfig: {emptyText: '<div style="padding:12px;color:#6b7b8c">Aucun produit dans la liste.</div>', deferEmptyText: false},
                    columns: [
                        {header: 'CIP', dataIndex: 'cip', width: 95, renderer: code},
                        {header: 'Désignation', dataIndex: 'produit', flex: 2, minWidth: 200, renderer: code},
                        {header: 'Quantité', dataIndex: 'quantite', width: 80, align: 'right', renderer: nombre},
                        {header: 'Prix d\'achat', dataIndex: 'prixAchat', width: 95, align: 'right', renderer: nombre},
                        {header: 'Montant', dataIndex: 'montant', width: 95, align: 'right', renderer: nombre},
                        {header: 'Commentaire', dataIndex: 'commentaire', flex: 1, minWidth: 120, renderer: function (v, m) {
                                m.tdAttr = v ? 'data-qtip="' + code(code(v)) + '"' : '';
                                return code(v || '');
                            }},
                        {xtype: 'actioncolumn', width: 40, align: 'center', sortable: false, menuDisabled: true, items: [{
                                    icon: 'resources/images/icons/fam/delete.png', tooltip: 'Retirer de la liste',
                                    handler: function (vue, i, j, item, e) {
                                        var rec = vue.getStore().getAt(i);
                                        PrestigeConfirmation.icone(e.getTarget(), 'Retirer ?', function () {
                                            me.retirer(rec);
                                        });
                                    }}]}
                    ]
                }],
            dockedItems: [{
                    xtype: 'toolbar', dock: 'bottom', ui: 'footer',
                    items: [{xtype: 'tbtext', itemId: 'srTotal', text: ''}, '->',
                        {text: 'Imprimer', itemId: 'srImprimer', iconCls: 'printable', disabled: true, handler: function () {
                                window.open('../api/v1/rupture/' + encodeURIComponent(me.liste.id) + '/pdf', '_blank');
                            }},
                        {text: 'Fermer', itemId: 'srFermer', handler: function () {
                                me.close();
                            }}]
                }]
        });
        me.callParent(arguments);
        me.on('show', function () {
            me.down('#srGrossiste').focus(false, 150);
        }, me, {single: true});
    },

    dire: function (html) {
        this.down('#srEtat').update(html);
    },

    /** Appel serveur : la reponse d'un choix abandonne entre-temps est ignoree. */
    lire: function (url, params, suite) {
        var me = this, jeton = me.jeton = (me.jeton || 0) + 1;
        Ext.Ajax.request({
            url: '../api/v1/rupture/' + url, method: 'GET', params: params,
            callback: function (opt, ok, r) {
                if (me.isDestroyed || jeton !== me.jeton) {
                    return;
                }
                var o = ok ? Ext.decode(r.responseText, true) || {} : {};
                if (o.success) {
                    suite(o);
                } else {
                    PrestigeToast.afficher(o.msg || 'Lecture impossible. Réessayez.', {niveau: 'erreur', titre: 'Rupture'});
                }
            }
        });
    },

    choisirGrossiste: function (grossisteId) {
        var me = this;
        me.liste = null;
        me.saisiePrete(false);
        me.lignes.removeAll();
        me.resumer();
        me.down('#srChoix').hide();
        me.dire('Recherche de ses listes…');
        me.lire('manuelle/listes', {grossisteId: grossisteId}, function (o) {
            if (!o.data.length) {
                me.nouvelle();
                return;
            }
            me.listes.loadData(o.data);
            me.down('#srListe').setValue(o.data[0].id);
            me.down('#srChoix').show();
            me.dire('');
            me.down('#srContinuer').focus(false, 50);
        });
    },

    continuer: function (id) {
        var me = this;
        if (!id) {
            return;
        }
        me.lire(encodeURIComponent(id) + '/contenu', {}, function (o) {
            me.montrer(o);
            me.down('#srDate').setValue(Ext.Date.parse(o.date, 'Y-m-d'));
            me.down('#srChoix').hide();
            me.saisiePrete(true);
        });
    },

    nouvelle: function () {
        var me = this;
        /* une lecture encore en route ne remplace pas la nouvelle liste */
        me.jeton = (me.jeton || 0) + 1;
        me.liste = null;
        me.lignes.removeAll();
        me.resumer();
        me.down('#srChoix').hide();
        me.down('#srDate').setValue(Ext.Date.clearTime(new Date()));
        me.dire('<b>Nouvelle liste</b> : elle est créée avec son premier produit.');
        me.saisiePrete(true);
    },

    /** Date libre seulement pour une liste qui n'existe pas encore : une liste garde la sienne. */
    saisiePrete: function (oui) {
        var me = this;
        me.down('#srLigne').setDisabled(!oui);
        me.down('#srDate').setDisabled(!oui || !!me.liste);
        if (oui) {
            me.down('#srProduit').focus(true, 80);
        }
    },

    montrer: function (o) {
        var me = this;
        me.liste = {id: o.id, reference: o.reference, date: Ext.Date.parse(o.date, 'Y-m-d')};
        me.lignes.loadData(o.data);
        me.dire('Liste <b>' + Ext.String.htmlEncode(o.reference) + '</b>');
        me.resumer(o);
    },

    resumer: function (o) {
        var n = o ? o.data.length : 0, f = function (v) {
            return Ext.util.Format.number(v, '0,000').replace(/[.,]/g, ' ');
        };
        this.down('#srTotal').setText(n ? '<b>' + n + '</b> produit' + (n > 1 ? 's' : '') + ', quantité ' + f(o.quantite) + ', achat ' + f(o.montant) + ' F' : '');
        this.down('#srImprimer').setDisabled(!n);
    },

    /** Quantite habituelle du produit ; une quantite deja tapee est gardee. */
    proposer: function (produitId) {
        var me = this, q = me.down('#srQuantite'), depart = q.changements, tape = q.getRawValue();
        Ext.Ajax.request({
            url: '../api/v1/rupture/manuelle/proposition', method: 'GET', params: {produitId: produitId},
            success: function (r) {
                var o = Ext.decode(r.responseText, true) || {};
                if (!me.isDestroyed && o.success && me.down('#srProduit').getValue() === produitId && q.changements === depart && q.getRawValue() === tape) {
                    q.setValue(o.quantite);
                    if (q.hasFocus) {
                        q.selectText();
                    }
                }
            }
        });
    },

    ajouter: function () {
        var me = this, b = me.down('#srEnregistrer'), date = me.down('#srDate').getValue();
        if (b.disabled || me.down('#srLigne').disabled) {
            return;
        }
        if (!me.down('#srEntete').getForm().isValid() || !me.down('#srLigne').getForm().isValid() || !date) {
            PrestigeToast.afficher('Produit, grossiste, date et quantité sont obligatoires.', {niveau: 'alerte', titre: 'Rupture'});
            return;
        }
        var envoi = {produitId: me.down('#srProduit').getValue(), grossisteId: me.down('#srGrossiste').getValue(), date: Ext.Date.format(date, 'Y-m-d'),
            quantite: me.down('#srQuantite').getValue(), commentaire: me.down('#srCommentaire').getValue()};
        if (me.liste) {
            envoi.ruptureId = me.liste.id;
        } else {
            envoi.nouvelleListe = true;
        }
        /* le grossiste ne change pas pendant l'enregistrement : la reponse porte sur la liste affichee */
        b.disable();
        me.down('#srGrossiste').disable();
        Ext.Ajax.request({
            url: '../api/v1/rupture/manuelle', method: 'POST', headers: {'Content-Type': 'application/json'}, jsonData: envoi,
            callback: function (opt, ok, r) {
                var o = ok ? Ext.decode(r.responseText, true) || {} : {};
                PrestigeToast.afficher(o.msg || (o.success ? 'Rupture enregistrée.' : 'Rupture non enregistrée : le serveur n\'a pas répondu.'),
                        {niveau: o.success ? 'ok' : 'erreur', titre: 'Rupture', duree: o.success ? 4000 : 10000});
                if (o.success) {
                    me.fireEvent('ruptureModifiee', date);
                }
                if (me.isDestroyed) {
                    return;
                }
                b.enable();
                me.down('#srGrossiste').enable();
                if (o.listeAbsente) {
                    me.choisirGrossiste(envoi.grossisteId);
                    return;
                }
                if (!o.success) {
                    return;
                }
                Ext.each(['#srProduit', '#srCommentaire'], function (c) {
                    me.down(c).setValue(null);
                    me.down(c).clearInvalid();
                });
                me.down('#srQuantite').setValue(1);
                me.liste = me.liste || {id: o.ruptureId, reference: o.reference, date: date};
                me.saisiePrete(true);
                me.lire(encodeURIComponent(o.ruptureId) + '/contenu', {}, function (c) {
                    me.montrer(c);
                });
            }
        });
    },

    retirer: function (rec) {
        var me = this, id = me.liste && me.liste.id;
        Ext.Ajax.request({
            url: '../api/v1/rupture/manuelle/ligne/' + encodeURIComponent(rec.get('id')), method: 'DELETE',
            callback: function (opt, ok, r) {
                var o = ok ? Ext.decode(r.responseText, true) || {} : {};
                PrestigeToast.afficher(o.msg || 'Rupture non retirée : le serveur n\'a pas répondu.', {niveau: o.success ? 'ok' : 'erreur', titre: 'Rupture'});
                if (!o.success) {
                    return;
                }
                me.fireEvent('ruptureModifiee', null);
                /* autre grossiste ou autre liste choisis avant la reponse : la fenetre reste telle quelle */
                if (me.isDestroyed || !me.liste || me.liste.id !== id) {
                    return;
                }
                if (o.listeVide) {
                    me.nouvelle();
                } else {
                    me.continuer(me.liste.id);
                }
            }
        });
    }
});
