/* global Ext, PrestigeConfirmation */

/*
 * Contre-indications a la vente (demande du 05/12/2026) : menu « Contre-indications » (SERVICE CLIENT, droit
 * P_CONTRE_INDICATION_REGLES). Les regles de l'officine : un terrain ou une allergie du dossier du client x une cible
 * (mots du nom des produits, une DCI ou un article), une gravite, le message et la conduite a tenir affiches a la vente.
 *  - Liste a gauche, formulaire a droite : aucune fenetre ; « Enregistrer » et « Désactiver » se confirment dans le
 *    bouton.
 *  - « Produits visés » montre les articles du rayon que la saisie reconnait, avant d'enregistrer.
 *  - Une regle ne se supprime pas : elle se desactive (les levees tracees la gardent).
 *  - Les regles livrees sont « à relire par un pharmacien » tant qu'elles n'ont pas ete enregistrees ici.
 */
Ext.define('testextjs.view.serviceclient.ContreIndications', {
    extend: 'Ext.panel.Panel',
    xtype: 'contreindications',
    cls: 'ci-gestion',
    title: 'Contre-indications du dossier client à la vente',
    layout: {type: 'hbox', align: 'stretch'},
    minHeight: 560,
    bodyPadding: 6,

    GRAVITES: [[3, 'Contre-indication (bloque en mode B)'], [2, 'Association déconseillée'], [1, 'Précaution d\'emploi']],
    TYPES: [['MOT', 'Mots du nom des produits'], ['DCI', 'Une DCI'], ['ARTICLE', 'Un article précis']],

    initComponent: function () {
        const me = this;
        me.regles = Ext.create('Ext.data.Store', {
            fields: ['id', 'terrainId', 'terrain', 'categorie', 'typeCible', 'cible', 'exclure', 'libelle',
                {name: 'gravite', type: 'int'}, 'niveau', 'message', 'conduite', 'source',
                {name: 'actif', type: 'boolean'}, {name: 'aRelire', type: 'boolean'}, {name: 'levees', type: 'int'}],
            proxy: {type: 'ajax', url: '../api/v1/contre-indications/regles', reader: {type: 'json', root: 'data'}},
            autoLoad: false
        });
        me.terrains = Ext.create('Ext.data.Store', {
            fields: ['id', 'libelle', 'categorie', {name: 'actif', type: 'boolean'}],
            proxy: {type: 'ajax', url: '../api/v1/ordonnance-client/terrains', extraParams: {tous: true},
                reader: {type: 'json', root: 'data'}},
            autoLoad: true
        });
        const enc = Ext.String.htmlEncode;
        me.items = [{
                xtype: 'gridpanel', itemId: 'ciGrille', flex: 3, store: me.regles, margin: '0 6 0 0',
                viewConfig: {emptyText: 'Aucune règle.', deferEmptyText: false,
                    getRowClass: function (r) {
                        return r.get('actif') ? '' : 'ci-inactive';
                    }},
                dockedItems: [{xtype: 'toolbar', dock: 'top', items: [
                            {xtype: 'component', itemId: 'ciMode', html: ''},
                            '->',
                            {xtype: 'textfield', itemId: 'ciFiltre', rechercheSansSigne: true, emptyText: 'Chercher (terrain, cible, mot)', width: 230,
                                enableKeyEvents: true, listeners: {change: function () {
                                        me.filtrer();
                                    }}},
                            {xtype: 'checkbox', itemId: 'ciInactives', boxLabel: 'Désactivées aussi', margin: '0 8',
                                listeners: {change: function () {
                                        me.filtrer();
                                    }}},
                            {xtype: 'button', text: 'Nouvelle règle', itemId: 'ciNouvelle', handler: function () {
                                    me.editer(null);
                                }}
                        ]}],
                columns: [
                    {text: 'Terrain / allergie', dataIndex: 'terrain', flex: 1.2, renderer: function (v, m, r) {
                            return enc(v) + (r.get('categorie') === 'allergie' ? ' <span class="ci-cat">allergie</span>' : '');
                        }},
                    {text: 'Produits visés', dataIndex: 'libelle', flex: 1.2, renderer: function (v, m, r) {
                            m.tdAttr = 'data-qtip="' + enc(enc(r.get('cible'))) + '"';
                            return '<b>' + enc(v) + '</b>' + (r.get('aRelire') ? ' <span class="ci-relire">à relire</span>' : '');
                        }},
                    {text: 'Gravité', dataIndex: 'gravite', width: 170, renderer: function (v, m, r) {
                            return '<span class="ci-pastille g' + v + '">' + enc(r.get('niveau')) + '</span>';
                        }},
                    {text: 'Message affiché à la vente', dataIndex: 'message', flex: 2, renderer: function (v, m) {
                            m.tdAttr = 'data-qtip="' + enc(enc(v)) + '"';
                            return enc(v);
                        }},
                    {text: 'Levées', dataIndex: 'levees', width: 70, align: 'right'},
                    {text: 'Active', dataIndex: 'actif', width: 70, align: 'center', renderer: function (v) {
                            return v ? 'Oui' : 'Non';
                        }}
                ],
                listeners: {
                    select: function (sm, r) {
                        me.editer(r);
                    }
                }
            }, {
                xtype: 'form', itemId: 'ciForm', flex: 2, bodyPadding: 10, autoScroll: true, title: 'Nouvelle règle',
                defaults: {anchor: '100%', labelWidth: 120, labelAlign: 'right'},
                items: [
                    {xtype: 'hiddenfield', name: 'id'},
                    {xtype: 'combo', name: 'terrainId', fieldLabel: 'Terrain / allergie', store: me.terrains,
                        queryMode: 'local', displayField: 'libelle', valueField: 'id', forceSelection: true,
                        editable: false, allowBlank: false},
                    {xtype: 'combo', name: 'typeCible', fieldLabel: 'Produits visés par', editable: false,
                        store: me.TYPES, queryMode: 'local', value: 'MOT', listeners: {change: function (c, v) {
                                me.typeCible(v);
                            }}},
                    {xtype: 'textareafield', name: 'cibleMots', itemId: 'ciMots', fieldLabel: 'Mots du nom', height: 70,
                        emptyText: 'IBUPROFENE, ADVIL, NUROFEN (début de mot, séparés par des virgules)'},
                    {xtype: 'textfield', name: 'exclure', itemId: 'ciExclure', fieldLabel: 'Sauf les formes',
                        emptyText: 'GEL, CREME, COLLYRE (mot exact)'},
                    {xtype: 'combo', name: 'cibleDci', itemId: 'ciDci', rechercheSansSigne: true, fieldLabel: 'DCI', hidden: true,
                        minChars: 2, queryParam: 'query', displayField: 'str_NAME', valueField: 'lg_DCI_ID',
                        pageSize: 20, store: Ext.create('Ext.data.Store', {fields: ['lg_DCI_ID', 'str_NAME'], pageSize: 20,
                            proxy: {type: 'ajax', url: '../api/v1/common/dcis',
                                reader: {type: 'json', root: 'results', totalProperty: 'total'}}})},
                    {xtype: 'combo', name: 'cibleArticle', itemId: 'ciArticle', rechercheSansSigne: true, fieldLabel: 'Article', hidden: true,
                        minChars: 2, queryParam: 'query', displayField: 'str_DESCRIPTION', valueField: 'lg_FAMILLE_ID',
                        pageSize: 20, store: Ext.create('Ext.data.Store', {fields: ['lg_FAMILLE_ID', 'str_DESCRIPTION', 'CIP'],
                            pageSize: 20, proxy: {type: 'ajax', url: '../api/v1/produit-search/produits',
                                reader: {type: 'json', root: 'data', totalProperty: 'total'}}})},
                    {xtype: 'textfield', name: 'libelle', fieldLabel: 'Nom de la cible', maxLength: 80,
                        emptyText: 'ex. AINS, Corticoïdes, Pénicillines', allowBlank: false},
                    {xtype: 'combo', name: 'gravite', fieldLabel: 'Gravité', editable: false, store: me.GRAVITES,
                        queryMode: 'local', value: 3},
                    {xtype: 'textareafield', name: 'message', fieldLabel: 'Message à la vente', height: 60, maxLength: 500,
                        allowBlank: false},
                    {xtype: 'textareafield', name: 'conduite', fieldLabel: 'Conduite à tenir', height: 50, maxLength: 500},
                    {xtype: 'textfield', name: 'source', fieldLabel: 'Source', maxLength: 200, emptyText: 'RCP, thésaurus ANSM...'},
                    {xtype: 'checkbox', name: 'actif', fieldLabel: 'Active', inputValue: true, uncheckedValue: false, checked: true},
                    {xtype: 'component', itemId: 'ciApercu', cls: 'ci-apercu', html: ''}
                ],
                dockedItems: [{xtype: 'toolbar', dock: 'bottom', items: [
                            {xtype: 'button', text: 'Produits visés', itemId: 'ciBtnApercu', handler: function () {
                                    me.apercu();
                                }},
                            '->',
                            {xtype: 'button', text: 'Désactiver', itemId: 'ciBtnActiver', hidden: true, handler: function (b) {
                                    PrestigeConfirmation.bouton(b, b.ciActif ? 'DÉSACTIVER ?' : 'ACTIVER ?', function () {
                                        me.activer(b);
                                    });
                                }},
                            {xtype: 'button', text: 'Enregistrer', itemId: 'ciBtnEnregistrer', handler: function (b) {
                                    if (!me.down('#ciForm').getForm().isValid()) {
                                        me.message('Complétez les champs en rouge.', true);
                                        return;
                                    }
                                    PrestigeConfirmation.bouton(b, 'ENREGISTRER ?', function () {
                                        me.enregistrer(b);
                                    });
                                }}
                        ]}]
            }];
        me.callParent(arguments);
        me.on('afterrender', function () {
            me.charger();
        });
    },

    charger: function (garderId) {
        const me = this;
        me.regles.load({callback: function (recs, op, ok) {
                const r = op && op.response ? Ext.JSON.decode(op.response.responseText, true) : null;
                if (!ok || !r || !r.success) {
                    me.message((r && r.msg) || 'La liste des règles n\'a pas pu être lue.', true);
                    return;
                }
                me.down('#ciMode').update(r.mode === 'B'
                        ? '<span class="ci-mode b">Mode B : une contre-indication bloque la vente tant qu\'elle n\'est pas levée</span>'
                        : '<span class="ci-mode">Mode A : avertissement à la vente (paramètre KEY_CONTRE_INDICATION_MODE)</span>');
                me.filtrer();
                if (garderId) {
                    const rec = me.regles.findRecord('id', garderId, 0, false, true, true);
                    if (rec) {
                        me.down('#ciGrille').getSelectionModel().select(rec);
                    }
                }
            }});
    },
    filtrer: function () {
        const me = this, t = (me.down('#ciFiltre').getValue() || '').toUpperCase(),
                tout = me.down('#ciInactives').getValue();
        me.regles.clearFilter(true);
        me.regles.filterBy(function (r) {
            if (!tout && !r.get('actif')) {
                return false;
            }
            return !t || [r.get('terrain'), r.get('libelle'), r.get('cible'), r.get('message')].join(' ').toUpperCase().indexOf(t) >= 0;
        });
    },
    typeCible: function (v) {
        const me = this;
        me.down('#ciMots').setVisible(v === 'MOT');
        me.down('#ciExclure').setVisible(v === 'MOT');
        me.down('#ciDci').setVisible(v === 'DCI');
        me.down('#ciArticle').setVisible(v === 'ARTICLE');
        me.down('#ciBtnApercu').setVisible(v === 'MOT');
    },
    editer: function (r) {
        const me = this, f = me.down('#ciForm'), form = f.getForm();
        form.reset();
        me.down('#ciApercu').update('');
        const b = me.down('#ciBtnActiver');
        if (!r) {
            me.down('#ciGrille').getSelectionModel().deselectAll(true);
            f.setTitle('Nouvelle règle');
            b.hide();
            me.typeCible('MOT');
            return;
        }
        f.setTitle('Règle : ' + Ext.String.htmlEncode(r.get('terrain')) + ' × ' + Ext.String.htmlEncode(r.get('libelle')));
        form.setValues({id: r.get('id'), terrainId: r.get('terrainId'), typeCible: r.get('typeCible'),
            cibleMots: r.get('typeCible') === 'MOT' ? r.get('cible') : '', exclure: r.get('exclure'),
            libelle: r.get('libelle'), gravite: r.get('gravite'), message: r.get('message'),
            conduite: r.get('conduite'), source: r.get('source'), actif: r.get('actif')});
        if (r.get('typeCible') === 'DCI') {
            me.down('#ciDci').setValue(r.get('cible'));
        } else if (r.get('typeCible') === 'ARTICLE') {
            me.down('#ciArticle').setValue(r.get('cible'));
        }
        me.typeCible(r.get('typeCible'));
        b.ciActif = r.get('actif');
        b.setText(r.get('actif') ? 'Désactiver' : 'Activer');
        b.show();
    },
    valeurs: function () {
        const me = this, v = me.down('#ciForm').getForm().getValues();
        const type = v.typeCible || 'MOT';
        return {id: v.id || null, terrainId: v.terrainId, typeCible: type,
            cible: type === 'MOT' ? v.cibleMots : (type === 'DCI' ? me.down('#ciDci').getValue() : me.down('#ciArticle').getValue()),
            exclure: type === 'MOT' ? v.exclure : '', libelle: v.libelle, gravite: parseInt(v.gravite, 10),
            message: v.message, conduite: v.conduite, source: v.source, actif: v.actif === true || v.actif === 'true'};
    },
    enregistrer: function (b) {
        const me = this, q = me.valeurs();
        b.disable();
        Ext.Ajax.request({method: 'POST', url: '../api/v1/contre-indications/regles', headers: {'Content-Type': 'application/json'},
            params: Ext.JSON.encode(q),
            success: function (rep) {
                b.enable();
                const r = Ext.JSON.decode(rep.responseText, true) || {};
                me.message(r.success ? 'Règle enregistrée.' : (r.msg || 'La règle n\'a pas été enregistrée.'), !r.success);
                if (r.success) {
                    me.charger(r.id);
                }
            },
            failure: function (rep) {
                b.enable();
                const r = Ext.JSON.decode(rep.responseText, true) || {};
                me.message(r.msg || ('Erreur ' + rep.status), true);
            }});
    },
    activer: function (b) {
        const me = this, id = me.down('#ciForm').getForm().getValues().id;
        Ext.Ajax.request({method: 'POST', url: '../api/v1/contre-indications/regles/' + encodeURIComponent(id) + '/actif',
            headers: {'Content-Type': 'application/json'}, params: Ext.JSON.encode({actif: !b.ciActif}),
            success: function (rep) {
                const r = Ext.JSON.decode(rep.responseText, true) || {};
                me.message(r.message || r.msg, !r.success);
                me.charger(id);
            }});
    },
    apercu: function () {
        const me = this, q = me.valeurs(), zone = me.down('#ciApercu');
        zone.update('Recherche des produits visés…');
        Ext.Ajax.request({method: 'POST', url: '../api/v1/contre-indications/regles/apercu',
            headers: {'Content-Type': 'application/json'}, params: Ext.JSON.encode(q),
            success: function (rep) {
                const r = Ext.JSON.decode(rep.responseText, true) || {};
                if (!r.success) {
                    zone.update(Ext.String.htmlEncode(r.msg || 'Aperçu impossible.'));
                    return;
                }
                let h = '<b>' + r.total + ' produit' + (r.total > 1 ? 's' : '') + ' du rayon visé' + (r.total > 1 ? 's' : '') + '</b>'
                        + (r.total > r.data.length ? ' (les ' + r.data.length + ' premiers)' : '') + '<br>';
                Ext.each(r.data, function (p) {
                    h += Ext.String.htmlEncode(p.nom) + '<br>';
                });
                zone.update(h);
            }});
    },
    message: function (texte, erreur) {
        if (window.PrestigeToast) {
            PrestigeToast.afficher(texte, {niveau: erreur ? 'alerte' : 'info', titre: 'Contre-indications'});
        } else {
            Ext.toast ? Ext.toast(texte) : null;
        }
    }
});
