/* global Ext, PrestigeConfirmation, PrestigeModeFne */

/*
 * Menu « Paramètres FNE » (PARAMETRAGES, demande du 22/12) : comptes Production et Test cote a cote, bascule manuelle
 * (jamais automatique) et historique. La cle n'est jamais recue du serveur : seulement « renseignée » ou « absente ».
 * Confirmation dans le bouton, messages dans la page, aucune fenetre. Route : ../api/v1/fne-parametres.
 */
Ext.define('testextjs.view.fne.ParametresFne', {
    extend: 'Ext.panel.Panel',
    xtype: 'parametresfne',
    title: 'Paramètres FNE',
    layout: {type: 'vbox', align: 'stretch'},
    bodyPadding: 10,
    autoScroll: true,

    initComponent: function () {
        var me = this;
        me.mode = null;
        me.items = [{
                xtype: 'container', layout: {type: 'hbox', align: 'middle'}, margin: '0 0 8 0',
                items: [
                    {xtype: 'component', itemId: 'modeActif', flex: 1, minHeight: 24, html: 'Lecture du mode…'},
                    {xtype: 'button', itemId: 'btnBascule', text: 'Basculer', iconCls: 'fa fa-toggle-off',
                        enableToggle: false, disabled: true, minWidth: 210, handler: function (b) {
                            me.demanderBascule(b);
                        }}
                ]
            }, {
                xtype: 'component', itemId: 'message', minHeight: 20, margin: '0 0 6 0', html: ''
            }, {
                xtype: 'container', layout: {type: 'hbox', align: 'stretch'}, margin: '0 0 10 0',
                items: [me.carte('PRODUCTION', 'Production (compte réel)', '0 10 0 0'),
                    me.carte('TEST', 'Test (essais, sans valeur fiscale)', '0')]
            }, {
                xtype: 'grid', itemId: 'historique', title: 'Historique', flex: 1, minHeight: 120,
                emptyText: 'Aucune bascule ni modification pour l\'instant.',
                store: Ext.create('Ext.data.Store', {
                    fields: ['date', 'auteur', 'action', 'compte', 'champ', 'ancien', 'nouveau'], data: []
                }),
                columns: [
                    {text: 'Date', dataIndex: 'date', width: 140},
                    {text: 'Par', dataIndex: 'auteur', width: 160, renderer: me.texte},
                    {text: 'Action', dataIndex: 'action', width: 210, renderer: function (v, m, r) {
                            return v === 'BASCULE' ? '<b>Bascule du mode</b>' : 'Compte '
                                    + (r.get('compte') === 'TEST' ? 'Test' : 'Production') + ' : '
                                    + Ext.String.htmlEncode(r.get('champ'));
                        }},
                    {text: 'Avant', dataIndex: 'ancien', flex: 1, minWidth: 120, renderer: me.texte},
                    {text: 'Après', dataIndex: 'nouveau', flex: 1, minWidth: 120, renderer: me.texte}
                ]
            }];
        me.callParent(arguments);
        PrestigeModeFne.suivre(me);
        me.on('afterrender', me.recharger, me);
    },

    texte: function (v, meta) {
        var t = Ext.String.htmlEncode(v || '');
        if (meta && t) {
            meta.tdAttr = 'title="' + t.replace(/"/g, '&quot;') + '"';
        }
        return t;
    },

    carte: function (mode, titre, marge) {
        var me = this;
        return {
            xtype: 'form', itemId: 'compte' + mode, title: titre, flex: 1, margin: marge, bodyPadding: 8, border: true,
            defaults: {labelAlign: 'left', labelWidth: 150, anchor: '100%', margin: '0 0 5 0'},
            items: [
                {xtype: 'textfield', name: 'url', fieldLabel: 'Adresse de certification', maxLength: 300,
                    emptyText: 'https://…/external/invoices/sign'},
                {xtype: 'textfield', name: 'pointDeVente', fieldLabel: 'Point de vente', maxLength: 100},
                /* jamais remplie par le serveur ; autocomplete coupe : le navigateur ne propose pas un autre secret */
                {xtype: 'textfield', name: 'cle', inputType: 'password', fieldLabel: 'Clé', maxLength: 500,
                    emptyText: 'Laisser vide pour garder la clé', listeners: {
                        afterrender: function (f) {
                            f.inputEl.set({autocomplete: 'new-password'});
                        }
                    }},
                {xtype: 'component', itemId: 'etatCle', minHeight: 36, html: ''},
                {xtype: 'button', itemId: 'btnEnregistrer' + mode, anchor: '', text: 'Enregistrer',
                    iconCls: 'fa fa-save', handler: function (b) {
                        PrestigeConfirmation.bouton(b, 'Confirmer ?', function () {
                            me.enregistrer(mode, b);
                        });
                    }}
            ]
        };
    },

    dire: function (texte, erreur) {
        this.down('#message').update(texte ? '<span role="status" style="color:' + (erreur ? '#b91c1c' : '#15803d')
                + '">' + Ext.String.htmlEncode(texte) + '</span>' : '');
    },

    appeler: function (methode, suffixe, corps, bouton, fin) {
        var me = this;
        if (bouton) {
            bouton.setDisabled(true);
        }
        Ext.Ajax.request({
            url: '../api/v1/fne-parametres' + suffixe, method: methode, jsonData: corps || undefined,
            callback: function (o, ok, rep) {
                var r = Ext.JSON.decode(rep.responseText, true) || {};
                if (me.isDestroyed) {
                    return;
                }
                if (bouton) {
                    bouton.setDisabled(false);
                }
                if (!ok || !r.success) {
                    me.dire(r.message || r.msg || 'Le serveur n\'a pas répondu.', true);
                    if (fin) {
                        fin(false);
                    }
                    return;
                }
                me.remplir(r, suffixe);
                me.dire(r.message || '');
                if (fin) {
                    fin(true);
                }
            }
        });
    },

    recharger: function () {
        this.appeler('GET', '');
    },

    /** Apres un enregistrement, seule la carte enregistree est relue : une saisie en cours dans l'autre reste. */
    remplir: function (r, suffixe) {
        var me = this, test = r.mode === 'TEST';
        me.mode = r.mode;
        me.down('#modeActif').update('<span style="font-size:15px">Mode actif : <b style="color:'
                + (test ? '#b45309' : '#15803d') + '">' + (test ? 'TEST' : 'PRODUCTION') + '</b>'
                + (r.depuis ? ' depuis le ' + Ext.String.htmlEncode(r.depuis)
                        + (r.par ? ', par ' + Ext.String.htmlEncode(r.par) : '') : '') + '</span>');
        var b = me.down('#btnBascule');
        b.setText(test ? 'Revenir en Production' : 'Passer en mode Test');
        b.setIconCls(test ? 'fa fa-toggle-on' : 'fa fa-toggle-off');
        b.setDisabled(false);
        Ext.each(r.comptes, function (c) {
            var f = me.down('#compte' + c.mode), fichier = [];
            if (suffixe && suffixe !== '/comptes/' + c.mode) {
                return;
            }
            f.getForm().setValues({url: c.url, pointDeVente: c.pointDeVente, cle: ''});
            if (c.urlDuFichier) {
                fichier.push('adresse');
            }
            if (c.pointDeVenteDuFichier) {
                fichier.push('point de vente');
            }
            if (c.cleDuFichier) {
                fichier.push('clé');
            }
            f.down('#etatCle').update('Clé : <b style="color:' + (c.cle === 'renseignée' ? '#15803d' : '#b91c1c') + '">'
                    + c.cle + '</b>' + (c.manquants.length ? '. Il manque : ' + c.manquants.join(', ') + '.' : '')
                    + (fichier.length ? '<br/><span style="color:#64748b">Repris du fichier du serveur : '
                            + fichier.join(', ') + '.</span>' : ''));
        });
        me.down('#historique').getStore().loadData(r.historique || []);
        PrestigeModeFne.recevoir(r);
    },

    enregistrer: function (mode, bouton) {
        var f = this.down('#compte' + mode).getForm();
        if (!f.isValid()) {
            this.dire('Une valeur est trop longue.', true);
            return;
        }
        var v = f.getValues();
        this.appeler('POST', '/comptes/' + mode, {url: v.url, pointDeVente: v.pointDeVente, cle: v.cle}, bouton);
    },

    demanderBascule: function (b) {
        var me = this, depuis = me.mode, vers = depuis === 'TEST' ? 'PRODUCTION' : 'TEST';
        PrestigeConfirmation.bouton(b, vers === 'TEST' ? 'Confirmer : passer en Test ?' : 'Confirmer : Production ?',
                function () {
                    me.appeler('POST', '/bascule', {depuis: depuis, vers: vers}, b, function (ok) {
                        if (!ok) {
                            /* le mode a pu changer sur un autre poste : l'ecran montre l'etat reel, le message reste */
                            var m = me.down('#message').el.dom.innerHTML;
                            me.appeler('GET', '', null, null, function () {
                                me.down('#message').update(m);
                            });
                        }
                    });
                });
    }
});
