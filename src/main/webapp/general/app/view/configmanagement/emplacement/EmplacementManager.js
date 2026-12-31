/* global Ext, PrestigeConfirmation, PrestigeToast */

/*
 * Menu « Emplacements / Dépôts » (GESTION DES TIERS-PAYANTS), presentation refaite le 31/12 (plan du 31/12, point 1).
 * API v1/emplacement-depot, droit P_SM_EMPLACEMENT. La liste occupe toute la largeur ; la fiche s'ouvre au-dessus, dans
 * l'ecran, pour creer ou modifier : aucune fenetre. La suppression se confirme sur l'icone et dit ce que le depot
 * contient encore.
 */
Ext.define('testextjs.view.configmanagement.emplacement.EmplacementManager', {
    extend: 'Ext.panel.Panel',
    xtype: 'emplacement',
    cls: 'emplacementsdepots',
    title: 'Emplacements / Dépôts',
    layout: 'fit',

    initComponent: function () {
        var me = this;
        var e = Ext.String.htmlEncode;
        me.store = Ext.create('Ext.data.Store', {
            fields: ['id', 'libelle', 'designation', 'typeDepotId', 'typeDepot', 'localite', 'nom', 'prenom', 'telephone',
                {name: 'memeLieu', type: 'boolean'}, {name: 'utilisateurs', type: 'int'}, {name: 'produits', type: 'int'}, {name: 'boites', type: 'int'}],
            pageSize: 20,
            proxy: {type: 'ajax', url: '../api/v1/emplacement-depot', timeout: 60000,
                reader: {type: 'json', root: 'data', totalProperty: 'total'}},
            listeners: {
                beforeload: function (st) {
                    st.getProxy().extraParams = {query: Ext.String.trim(me.down('#empRecherche').getValue() || ''),
                        type: me.down('#empFiltreType').getValue() || ''};
                },
                load: function (st, lignes, ok) {
                    var o = st.getProxy().getReader().rawData || {};
                    if (!me.isDestroyed && (!ok || o.success === false)) {
                        PrestigeToast.afficher(o.msg || 'Liste des dépôts indisponible (droit ou connexion).', {niveau: 'erreur'});
                    }
                }
            }
        });
        me.types = Ext.create('Ext.data.Store', {fields: ['id', 'libelle'], autoLoad: true,
            proxy: {type: 'ajax', url: '../api/v1/emplacement-depot/types', enablePaging: false, reader: {type: 'json', root: 'data'}}});
        var champ = function (nom, libelle, options) {
            return Ext.apply({xtype: 'textfield', name: nom, itemId: 'emp_' + nom, fieldLabel: libelle, labelAlign: 'top', labelSeparator: '',
                allowBlank: false, blankText: 'À renseigner', msgTarget: 'qtip', flex: 1, margin: '0 12 0 0'}, options);
        };
        /* deux lignes dans une cellule : le nom, puis ce qui le precise en gris */
        var deux = function (haut, bas) {
            return '<div style="font-weight:600;overflow:hidden;text-overflow:ellipsis">' + (e(haut) || '&nbsp;') + '</div>'
                    + '<div style="color:#5b6b7b;font-size:11px;overflow:hidden;text-overflow:ellipsis">' + (e(bas) || '&nbsp;') + '</div>';
        };
        var icone = function (img, bulle, action) {
            return {icon: 'resources/images/icons/fam/' + img, tooltip: bulle, handler: action};
        };
        Ext.apply(me, {
            dockedItems: [
                {xtype: 'toolbar', dock: 'top', padding: '6 8', items: [
                        {xtype: 'button', itemId: 'empNouveau', text: 'Nouveau dépôt', cls: 'ordo-btn-primaire', handler: function () {
                                me.ouvrirFiche(null);
                            }}, '-',
                        {xtype: 'textfield', itemId: 'empRecherche', width: 300, emptyText: 'Nom, localité, responsable ou téléphone',
                            listeners: {
                                /* la frappe, une fois finie ; « Entrée » relance la meme recherche */
                                change: {buffer: 350, fn: function () {
                                        if (!me.isDestroyed) {
                                            me.charger();
                                        }
                                    }},
                                specialkey: function (c, ev) {
                                    if (ev.getKey() === ev.ENTER) {
                                        me.charger();
                                    }
                                }}},
                        {xtype: 'combobox', itemId: 'empFiltreType', width: 190, store: me.types, valueField: 'id', displayField: 'libelle', queryMode: 'local',
                            editable: false, emptyText: 'Tous les types', listeners: {select: function () {
                                    me.charger();
                                }}},
                        {xtype: 'button', itemId: 'empTout', text: 'Tout afficher', cls: 'ordo-btn', handler: function () {
                                me.down('#empRecherche').setValue('');
                                me.down('#empFiltreType').clearValue();
                                me.charger();
                            }}
                    ]},
                {xtype: 'form', itemId: 'empFiche', dock: 'top', hidden: true, border: false, bodyPadding: '10 12 6 12',
                    bodyStyle: 'background:#f7f9fb;border-bottom:1px solid #d5dde6', items: [
                        {xtype: 'component', itemId: 'empTitre', style: 'font-weight:bold;font-size:14px;color:#1e3a5f;padding-bottom:6px', html: ''},
                        {xtype: 'container', layout: {type: 'hbox', align: 'top'}, items: [
                                champ('libelle', 'Libellé', {maxLength: 50, enforceMaxLength: true}),
                                champ('designation', 'Désignation', {maxLength: 255, enforceMaxLength: true}),
                                champ('typeDepotId', 'Type de dépôt', {xtype: 'combobox', store: me.types, valueField: 'id', displayField: 'libelle',
                                    queryMode: 'local', editable: false, emptyText: 'Choisir…'}),
                                champ('localite', 'Situation géographique', {maxLength: 255, enforceMaxLength: true, margin: 0})]},
                        {xtype: 'container', layout: {type: 'hbox', align: 'top'}, margin: '6 0 0 0', items: [
                                champ('nom', 'Nom du responsable', {maxLength: 50, enforceMaxLength: true}),
                                champ('prenom', 'Prénom(s)', {maxLength: 50, enforceMaxLength: true}),
                                champ('telephone', 'Téléphone', {maxLength: 20, enforceMaxLength: true}),
                                {xtype: 'checkbox', name: 'memeLieu', itemId: 'emp_memeLieu', boxLabel: 'Dans les mêmes locaux que l\'officine', flex: 1,
                                    margin: '22 0 0 0', inputValue: true}]},
                        {xtype: 'container', layout: {type: 'hbox', align: 'middle'}, margin: '10 0 0 0', items: [
                                {xtype: 'component', itemId: 'empErreur', flex: 1, style: 'color:#c62828', html: ''},
                                {xtype: 'button', itemId: 'empAnnuler', text: 'Annuler', cls: 'ordo-btn', margin: '0 8 0 0', handler: function () {
                                        me.down('#empFiche').hide();
                                    }},
                                {xtype: 'button', itemId: 'empEnregistrer', text: 'Enregistrer', cls: 'ordo-btn-primaire', handler: function () {
                                        me.enregistrer();
                                    }}]}
                    ]}
            ],
            items: [{xtype: 'grid', itemId: 'empGrille', store: me.store, columnLines: true, border: false,
                    viewConfig: {deferEmptyText: false, emptyText: '<div style="padding:16px">Aucun dépôt. « Nouveau dépôt » en crée un.</div>'},
                    columns: {defaults: {menuDisabled: true}, items: [
                            {text: 'Dépôt', dataIndex: 'designation', flex: 2, minWidth: 170, renderer: function (v, m, r) {
                                    return deux(v, r.get('libelle'));
                                }},
                            {text: 'Type', dataIndex: 'typeDepot', width: 150, renderer: function (v) {
                                    return e(v);
                                }},
                            {text: 'Situation géographique', dataIndex: 'localite', flex: 1, minWidth: 130, renderer: function (v, m, r) {
                                    return deux(v, r.get('memeLieu') ? 'Mêmes locaux que l\'officine' : '');
                                }},
                            {text: 'Responsable', dataIndex: 'nom', flex: 1, minWidth: 150, renderer: function (v, m, r) {
                                    return deux(Ext.String.trim(v + ' ' + r.get('prenom')), r.get('telephone'));
                                }},
                            {text: 'Utilisateurs', dataIndex: 'utilisateurs', width: 90, align: 'right'},
                            {text: 'En stock', dataIndex: 'produits', width: 110, align: 'right', renderer: function (v, m, r) {
                                    return deux(Ext.util.Format.number(v, '0,000').replace(/[.,]/g, ' ') + ' produit' + (v > 1 ? 's' : ''),
                                            Ext.util.Format.number(r.get('boites'), '0,000').replace(/[.,]/g, ' ') + ' boîte' + (r.get('boites') > 1 ? 's' : ''));
                                }},
                            {xtype: 'actioncolumn', text: 'Actions', sortable: false, width: 76, align: 'center', items: [
                                    icone('page_white_edit.png', 'Modifier ce dépôt', function (vue, i, j, item, ev, r) {
                                        me.ouvrirFiche(r);
                                    }), {width: 14, icon: Ext.BLANK_IMAGE_URL, handler: Ext.emptyFn},
                                    icone('delete.png', 'Supprimer ce dépôt', function (vue, i, j, item, ev, r) {
                                        me.supprimer(ev.getTarget('img', 1, false) || ev.target, r);
                                    })]}
                        ]},
                    dockedItems: [{xtype: 'pagingtoolbar', dock: 'bottom', store: me.store, displayInfo: true}]
                }]
        });
        me.callParent(arguments);
        me.on('afterrender', me.charger, me, {single: true, delay: 1});
    },

    charger: function () {
        this.store.loadPage(1);
    },

    /** Fiche au-dessus de la liste : vide pour un nouveau depot, remplie pour une modification. */
    ouvrirFiche: function (r) {
        var me = this, fiche = me.down('#empFiche');
        me.enCours = r ? r.get('id') : null;
        me.down('#empTitre').update(r ? 'Modifier : ' + Ext.String.htmlEncode(r.get('designation')) : 'Nouveau dépôt');
        me.down('#empErreur').update('');
        fiche.show();
        fiche.getForm().reset();
        if (r) {
            fiche.getForm().setValues(r.getData());
        }
        fiche.getForm().clearInvalid();
        me.down('#emp_libelle').focus(true, 60);
    },

    enregistrer: function () {
        var me = this, fiche = me.down('#empFiche'), form = fiche.getForm(), bouton = me.down('#empEnregistrer');
        if (!form.isValid()) {
            var manque = form.getFields().filterBy(function (c) {
                return !c.isValid();
            });
            me.down('#empErreur').update('À renseigner : ' + manque.items.map(function (c) {
                return c.fieldLabel;
            }).join(', ') + '.');
            manque.first().focus(true);
            return;
        }
        var v = {};
        form.getFields().each(function (c) {
            v[c.name] = c.getValue();
        });
        me.down('#empErreur').update('');
        bouton.disable();
        me.appeler(me.enCours ? 'PUT' : 'POST', me.enCours, v, function (ok, msg) {
            bouton.enable();
            if (ok) {
                fiche.hide();
                PrestigeToast.afficher(msg, {niveau: 'ok'});
                me.store.load();
            } else {
                me.down('#empErreur').update(Ext.String.htmlEncode(msg));
            }
        });
    },

    supprimer: function (image, r) {
        var me = this, contient = [];
        if (r.get('produits') > 0) {
            contient.push(r.get('produits') + ' produit(s) en stock');
        }
        if (r.get('utilisateurs') > 0) {
            contient.push(r.get('utilisateurs') + ' utilisateur(s)');
        }
        PrestigeConfirmation.icone(image, 'Supprimer « ' + Ext.String.ellipsis(r.get('designation'), 40) + ' » ?' + (contient.length ? ' Encore ' + contient.join(' et ') : ''), function () {
            me.appeler('DELETE', r.get('id'), null, function (ok, msg) {
                PrestigeToast.afficher(msg, {niveau: ok ? 'ok' : 'erreur'});
                if (me.enCours === r.get('id')) {
                    me.down('#empFiche').hide();
                }
                /* derniere ligne d'une page : la page precedente */
                if (ok && me.store.getCount() === 1 && me.store.currentPage > 1) {
                    me.store.previousPage();
                } else {
                    me.store.load();
                }
            });
        });
    },

    appeler: function (methode, id, corps, suite) {
        var me = this, options = {
            method: methode, url: '../api/v1/emplacement-depot' + (id ? '/' + encodeURIComponent(id) : ''), timeout: 60000,
            headers: {'Content-Type': 'application/json'},
            callback: function (o, succes, response) {
                if (me.isDestroyed) {
                    return;
                }
                var r = Ext.JSON.decode((response && response.responseText) || '', true) || {};
                suite(succes && r.success === true, r.msg || 'Le serveur n\'a pas répondu (erreur ' + (response ? response.status : '?') + ').');
            }};
        if (corps) {
            options.jsonData = corps;
        }
        Ext.Ajax.request(options);
    }
});
