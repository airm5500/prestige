/* global Ext, PrestigeConfirmation */

/*
 * Configuration des fichiers grossiste (demande du 23/12) : onglet « Fichiers d'importation » du menu Grossiste.
 *  1. grossiste, puis modele existant ou « Nouveau modèle » ;
 *  2. fichier d'exemple : Prestige propose le separateur, la ligne de titres et la colonne de chaque rubrique ;
 *  3. l'utilisateur corrige, « Essayer » montre les lignes telles qu'elles seront importees (rien n'est ecrit) ;
 *  4. « Enregistrer » : le modele apparait dans les deux ecrans d'import des que ce grossiste est choisi.
 * Confirmation dans les boutons, aucune fenetre surgissante. Regles de lecture : fileupload.ModeleFichier.
 */
Ext.define('testextjs.view.configmanagement.grossiste.FichiersImport', {
    extend: 'Ext.panel.Panel',
    xtype: 'grossistefichiersimport',
    layout: 'border',
    border: false,
    header: false,
    URL: '../api/v1/grossiste-fichiers',
    INDISPENSABLES: ['CODE', 'QUANTITE'],
    AUTRES: 'AUTRES_CODES',

    statics: {
        /**
         * Modeles regles du grossiste, ajoutes en tete du choix du modele d'un ecran d'import (store name / value). Un
         * seul modele et rien de choisi : il est pris. enMasse : seulement ceux qui portent un numero de BL et les prix.
         */
        modelesDuGrossiste: function (combo, grossisteId, enMasse) {
            var s = combo.getStore(), demande = combo.demandeModeles = (combo.demandeModeles || 0) + 1;
            var retirer = function () {
                s.remove(s.queryBy(function (r) {
                    return String(r.get('name')).indexOf('PERSO:') === 0;
                }).getRange());
            };
            retirer();
            if (String(combo.getValue() || '').indexOf('PERSO:') === 0) {
                combo.clearValue();
            }
            /* saisie libre en cours dans le champ grossiste : pas encore un identifiant choisi */
            if (!grossisteId) {
                return;
            }
            Ext.Ajax.request({
                url: '../api/v1/grossiste-fichiers', method: 'GET', params: {grossisteId: grossisteId},
                success: function (rep) {
                    if (combo.isDestroyed || combo.demandeModeles !== demande) {
                        return;
                    }
                    var o = Ext.JSON.decode(rep.responseText, true) || {};
                    var l = Ext.Array.filter(o.data || [], function (m) {
                        return !enMasse || m.enMasse;
                    });
                    retirer();
                    s.insert(0, Ext.Array.map(l, function (m) {
                        return {name: m.valeur, value: m.nom + ' (modèle de ce grossiste)'};
                    }));
                    if (l.length === 1 && !combo.getValue()) {
                        combo.setValue(l[0].valeur);
                    }
                }
            });
        }
    },

    initComponent: function () {
        var me = this;
        /* 1280 x 600 : barres serrees, le reglage et le resultat gardent la hauteur */
        if (!document.getElementById('fi-barre-style')) {
            Ext.util.CSS.createStyleSheet('.x-toolbar.fi-barre{margin:0 0 2px 0 !important;padding:4px 8px !important}', 'fi-barre-style');
        }
        me.colonnes = Ext.create('Ext.data.Store', {fields: ['cle', 'libelle', 'titre', 'occurrence', 'rang'], data: []});
        me.modeles = Ext.create('Ext.data.Store', {fields: ['id', 'nom', 'reglage', 'enMasse', 'version'], data: []});
        var grossistes = Ext.create('Ext.data.Store', {
            fields: ['id', 'libelle'], pageSize: 99999,
            proxy: {type: 'ajax', url: '../api/v1/common/grossiste', reader: {type: 'json', root: 'data', totalProperty: 'total'}},
            listeners: {load: function (s) {
                    s.remove(s.queryBy(function (r) { return r.get('id') === 'ALL'; }).getRange());
                }}
        });
        me.lignes = Ext.create('Ext.data.Store', {fields: [{name: 'ligne', type: 'int'}, 'bl', 'code', 'designation', {name: 'quantite', type: 'int'}, {name: 'ug', type: 'int'},
                {name: 'prixAchat', type: 'int'}, {name: 'prixPublic', type: 'int'}, 'tva', 'lot', 'peremption', {name: 'reconnu', type: 'boolean'}, {name: 'conflit', type: 'boolean'}], data: []});
        var texte = function (v) { return Ext.String.htmlEncode(v === null || v === undefined ? '' : String(v)); };
        var nombre = function (v) { return Ext.util.Format.number(v || 0, '0,000'); };
        Ext.apply(me, {
            dockedItems: [{
                    xtype: 'toolbar', dock: 'top', itemId: 'choixFichiers', cls: 'fi-barre', items: [
                        {xtype: 'combobox', itemId: 'fiGrossiste', fieldLabel: 'Grossiste', labelWidth: 62, store: grossistes, valueField: 'id', displayField: 'libelle',
                            queryMode: 'remote', minChars: 2, forceSelection: true, flex: 1, emptyText: 'Choisir le grossiste…', pageSize: 0,
                            listConfig: {getInnerTpl: function () { return '{libelle:htmlEncode}'; }},
                            listeners: {select: function () { me.chargerModeles(); }}},
                        {xtype: 'combobox', itemId: 'fiModele', fieldLabel: 'Modèle', labelWidth: 52, store: me.modeles, valueField: 'id', displayField: 'nom', queryMode: 'local',
                            editable: false, flex: 1, disabled: true, emptyText: 'Aucun modèle',
                            listeners: {select: function (c, l) { me.montrer(l[0]); }}},
                        {xtype: 'button', itemId: 'fiNouveau', text: 'Nouveau modèle', iconCls: 'addicon', disabled: true, handler: function () { me.nouveau(); }}
                    ]
                }, {
                    xtype: 'toolbar', dock: 'top', itemId: 'exempleFichiers', cls: 'fi-barre', items: [
                        {xtype: 'filefield', itemId: 'fiFichier', fieldLabel: 'Fichier d\'exemple', labelWidth: 112, labelStyle: 'white-space:nowrap', flex: 1, buttonText: 'Choisir…', emptyText: 'CSV, texte ou Excel reçu du grossiste',
                            listeners: {change: function () { me.proposer(true); }}},
                        {xtype: 'combobox', itemId: 'fiSeparateur', fieldLabel: 'Séparateur', labelWidth: 70, width: 205, editable: false, queryMode: 'local', valueField: 'v', displayField: 't', value: ';',
                            store: Ext.create('Ext.data.Store', {fields: ['v', 't'], data: [{v: ';', t: 'Point-virgule'}, {v: ',', t: 'Virgule'}, {v: 'TAB', t: 'Tabulation'}, {v: '|', t: 'Barre |'}]}),
                            listeners: {select: function () { me.proposer(false); }}},
                        {xtype: 'checkbox', itemId: 'fiEntete', boxLabel: 'Le fichier a une ligne de titres', checked: true, margin: '0 4 0 8',
                            listeners: {change: function (c, v) { me.champ('fiLigneTitres').setDisabled(!v); if (!me.pose) { me.proposer(false); } }}},
                        {xtype: 'numberfield', itemId: 'fiLigneTitres', fieldLabel: 'n°', labelWidth: 16, width: 70, minValue: 1, maxValue: 50, value: 1, allowDecimals: false, allowBlank: false,
                            listeners: {change: {buffer: 400, fn: function (c) { if (!me.pose && c.isValid()) { me.proposer(false); } }}}}
                    ]
                }, {
                    xtype: 'toolbar', dock: 'bottom', itemId: 'actionsFichiers', items: [
                        {xtype: 'textfield', itemId: 'fiNom', fieldLabel: 'Nom du modèle', labelWidth: 104, labelStyle: 'white-space:nowrap', width: 380, maxLength: 60, enforceMaxLength: true, emptyText: 'Exemple : BL janvier 2027'},
                        '->',
                        {xtype: 'button', itemId: 'fiSupprimer', text: 'Supprimer', disabled: true, handler: function (b) {
                                me.confirmer(b, 'Confirmer la suppression ?', function () { me.supprimer(); });
                            }},
                        {xtype: 'button', itemId: 'fiEssayer', text: 'Essayer', disabled: true, handler: function () { me.essayer(); }},
                        {xtype: 'button', itemId: 'fiEnregistrer', text: 'Enregistrer', cls: 'btn-primary', disabled: true, handler: function (b) {
                                if (!me.controler()) {
                                    return;
                                }
                                me.confirmer(b, me.modeleId ? 'Confirmer la modification ?' : 'Confirmer la création ?', function () { me.enregistrer(); });
                            }}
                    ]
                }, {xtype: 'toolbar', dock: 'bottom', itemId: 'etatFichiersBarre', items: [{xtype: 'component', itemId: 'fiEtat', flex: 1, html: ''}]}],
            items: [{
                    region: 'west', xtype: 'form', itemId: 'fiReglage', title: 'Où se trouve chaque information ?', width: 430, split: true, autoScroll: true, bodyPadding: '6 10', border: true,
                    defaults: {labelWidth: 190, anchor: '-18', labelStyle: 'white-space:nowrap'}, items: []
                }, {
                    region: 'center', xtype: 'tabpanel', itemId: 'fiVues', plain: true, items: [
                        {xtype: 'gridpanel', itemId: 'fiExemple', title: 'Fichier d\'exemple', columnLines: true, store: Ext.create('Ext.data.Store', {fields: [], data: []}), columns: [],
                            viewConfig: {emptyText: 'Choisissez un grossiste, puis un fichier d\'exemple reçu de lui.', deferEmptyText: false}},
                        {xtype: 'gridpanel', itemId: 'fiResultat', title: 'Résultat de l\'essai', columnLines: true, store: me.lignes, columns: [
                                {header: 'Ligne', dataIndex: 'ligne', width: 60, align: 'right'},
                                {header: 'N° BL', dataIndex: 'bl', width: 110, renderer: texte},
                                {header: 'Code', dataIndex: 'code', width: 105, renderer: texte},
                                {header: 'Désignation', dataIndex: 'designation', flex: 1, minWidth: 140, renderer: texte},
                                {header: 'Qté', dataIndex: 'quantite', width: 60, align: 'right', renderer: nombre},
                                {header: 'UG', dataIndex: 'ug', width: 54, align: 'right', renderer: nombre},
                                {header: 'Prix achat', dataIndex: 'prixAchat', width: 96, align: 'right', renderer: nombre},
                                {header: 'Prix public', dataIndex: 'prixPublic', width: 100, align: 'right', renderer: nombre},
                                {header: 'TVA', dataIndex: 'tva', width: 58, align: 'right', renderer: texte},
                                {header: 'Lot', dataIndex: 'lot', width: 100, renderer: texte},
                                {header: 'Péremption', dataIndex: 'peremption', width: 104, renderer: texte},
                                {header: 'Produit', dataIndex: 'reconnu', width: 88, renderer: function (v, m, r) {
                                        return r.get('conflit') ? '<b style="color:#b45309">À vérifier</b>' : v ? '<span style="color:#166534">Reconnu</span>' : '<b style="color:#b45309">Non reconnu</b>';
                                    }}],
                            viewConfig: {emptyText: 'Cliquez « Essayer » pour voir les lignes lues.', deferEmptyText: false}}]
                }]
        });
        me.callParent(arguments);
        me.on('afterrender', function () { me.chargerRubriques(); }, me, {single: true});
    },

    champ: function (id) { return this.down('#' + id); },

    etat: function (texte, ton) {
        this.champ('fiEtat').update('<div style="max-height:84px;overflow:auto;color:' + ({erreur: '#b91c1c', alerte: '#b45309'}[ton] || '#166534') + '">' + texte + '</div>');
        this.doLayout();
    },

    /** Reponse JSON ou refus lisible, quel que soit l'echec. */
    demander: function (options, suite) {
        var me = this;
        Ext.Ajax.request(Ext.apply({timeout: 120000, callback: function (o, ok, rep) {
                if (me.isDestroyed) {
                    return;
                }
                me.setLoading(false);
                suite(Ext.JSON.decode(rep.responseText || '', true) || {success: false, msg: 'Le serveur ne répond pas : rien n\'a été modifié.'});
            }}, options));
    },

    chargerRubriques: function (suite) {
        var me = this;
        if (me.rubriques) {
            return suite && suite();
        }
        me.demander({url: me.URL, method: 'GET', params: {grossisteId: ''}}, function (o) {
            if (!o.success) {
                return me.etat(Ext.String.htmlEncode(o.msg), 'erreur');
            }
            if (!me.rubriques) {
                me.rubriques = o.rubriques;
                me.construireReglage();
            }
            if (suite) {
                suite();
            }
        });
    },

    construireReglage: function () {
        var me = this, f = me.champ('fiReglage');
        var champs = Ext.Array.map(me.rubriques, function (r) {
            var plusieurs = r.cle === me.AUTRES;
            return {xtype: 'combobox', itemId: 'col-' + r.cle, rubrique: r.cle, fieldLabel: r.libelle + (Ext.Array.contains(me.INDISPENSABLES, r.cle) ? ' <b style="color:#b91c1c">*</b>' : ''),
                store: me.colonnes, valueField: 'cle', displayField: 'libelle', queryMode: 'local', editable: false, multiSelect: plusieurs, emptyText: 'Pas dans le fichier',
                trigger2Cls: 'x-form-clear-trigger', onTrigger2Click: function () { this.clearValue(); }, listeners: {change: function () { me.modifie(); }}};
        });
        champs.push({xtype: 'component', html: 'Lecture des valeurs', style: 'font-weight:bold;margin:10px 0 6px'},
                {xtype: 'combobox', itemId: 'fiDecimale', fieldLabel: 'Les prix s\'écrivent', editable: false, queryMode: 'local', valueField: 'v', displayField: 't', value: '.',
                    store: Ext.create('Ext.data.Store', {fields: ['v', 't'], data: [{v: '.', t: '1250.50 (point)'}, {v: ',', t: '1250,50 (virgule)'}]}), listeners: {change: function () { me.modifie(); }}},
                {xtype: 'combobox', itemId: 'fiDate', fieldLabel: 'Les dates s\'écrivent', editable: false, queryMode: 'local', valueField: 'v', displayField: 't', value: 'jj/mm/aaaa',
                    store: Ext.create('Ext.data.Store', {fields: ['v', 't'], data: [{v: 'jj/mm/aaaa', t: '31/12/2027'}, {v: 'aaaammjj', t: '20271231'}, {v: 'aaaa-mm-jj', t: '2027-12-31'}, {v: 'jjmmaaaa', t: '31122027'}, {v: 'mm/aaaa', t: '12/2027 (fin du mois)'}]}),
                    listeners: {change: function () { me.modifie(); }}},
                {xtype: 'checkbox', itemId: 'fiSansCode', boxLabel: 'Ignorer les lignes sans code (totaux, pied de page)', listeners: {change: function () { me.modifie(); }}},
                {xtype: 'checkbox', itemId: 'fiPrixNuls', boxLabel: 'Une ligne aux deux prix nuls compte en unités gratuites', listeners: {change: function () { me.modifie(); }}});
        f.add(champs);
    },

    /** Depuis la liste des grossistes (« Configurer les fichiers »). */
    ouvrir: function (id, libelle) {
        var c = this.champ('fiGrossiste');
        c.getStore().loadData([{id: id, libelle: libelle}]);
        c.setValue(id);
        delete c.lastQuery;
        this.chargerModeles();
    },

    chargerModeles: function (idAChoisir) {
        var me = this, g = me.champ('fiGrossiste').getValue();
        me.vider();
        me.champ('fiModele').clearValue();
        me.modeles.removeAll();
        if (!g) {
            return;
        }
        me.chargerRubriques(function () {
            me.demander({url: me.URL, method: 'GET', params: {grossisteId: g}}, function (o) {
                if (me.champ('fiGrossiste').getValue() !== g) {
                    return;
                }
                if (!o.success) {
                    return me.etat(Ext.String.htmlEncode(o.msg), 'erreur');
                }
                me.modeles.loadData(o.data);
                me.champ('fiModele').setDisabled(!o.data.length);
                me.champ('fiNouveau').enable();
                var r = o.data.length ? (idAChoisir && me.modeles.getById(idAChoisir)) || me.modeles.getAt(0) : null;
                if (r) {
                    me.champ('fiModele').setValue(r.get('id'));
                    me.montrer(r, !!idAChoisir);
                } else {
                    me.nouveau();
                }
            });
        });
    },

    vider: function () {
        var me = this;
        me.modeleId = null;
        me.version = null;
        me.demande = (me.demande || 0) + 1;
        me.fichier = null;
        me.champ('fiFichier').reset();
        me.champ('fiNom').setValue('');
        me.lignes.removeAll();
        me.champ('fiExemple').reconfigure(Ext.create('Ext.data.Store', {fields: [], data: []}), []);
        me.champ('fiVues').setActiveTab(0);
        me.poser({entete: true, ligneTitres: 1, separateur: ';'}, []);
        Ext.each(['fiEssayer', 'fiEnregistrer', 'fiSupprimer', 'fiNouveau'], function (x) { me.champ(x).disable(); });
        me.etat('');
    },

    nouveau: function () {
        var me = this;
        me.vider();
        me.champ('fiModele').clearValue();
        me.champ('fiNouveau').enable();
        me.etat('Nouveau modèle : choisissez un fichier reçu de ce grossiste, Prestige proposera les colonnes. Les modèles habituels restent disponibles sans réglage.');
    },

    montrer: function (r, garderEtat) {
        var me = this, g = r.get('reglage'), cols = g.listeColonnes || [];
        var message = garderEtat && me.dernierEtat;
        me.vider();
        me.modeleId = r.get('id');
        me.version = r.get('version');
        me.champ('fiNom').setValue(r.get('nom'));
        me.poser(g, cols);
        Ext.each(['fiSupprimer', 'fiNouveau', 'fiEnregistrer'], function (x) { me.champ(x).enable(); });
        me.etat(message || 'Modèle « ' + Ext.String.htmlEncode(r.get('nom')) + ' ». Pour le vérifier ou le corriger, choisissez un fichier d\'exemple.');
        me.dernierEtat = null;
    },

    cleDe: function (c, entete) {
        return entete ? c.titre + '\u0001' + c.occurrence : '#' + c.rang;
    },

    lettre: function (n) {
        var s = '';
        for (; n > 0; n = Math.floor((n - 1) / 26)) {
            s = String.fromCharCode(65 + (n - 1) % 26) + s;
        }
        return s;
    },

    /** Pose un reglage dans l'ecran ; cols : colonnes du fichier (exemple, ou celui du dernier enregistrement). */
    poser: function (g, cols) {
        var me = this, entete = g.entete !== false;
        me.pose = true;
        try {
            me.champ('fiSeparateur').setValue(g.separateur || ';');
            me.champ('fiEntete').setValue(entete);
            me.champ('fiLigneTitres').setValue(g.ligneTitres || 1);
            me.champ('fiLigneTitres').setDisabled(!entete);
            me.listeColonnes = cols;
            me.colonnes.loadData(Ext.Array.map(Ext.Array.filter(cols, function (c) {
                return !entete || c.titre;
            }), function (c) {
                return Ext.apply({cle: me.cleDe(c, entete), libelle: Ext.String.htmlEncode(me.lettre(c.rang) + (c.titre && entete ? ' : ' + c.titre : ' : colonne ' + c.rang))}, c);
            }));
            Ext.each(me.rubriques || [], function (r) {
                var x = me.champ('col-' + r.cle), l = Ext.Array.map((g.colonnes || {})[r.cle] || [], function (c) { return me.cleDe(c, entete); });
                x.clearValue();
                l = Ext.Array.filter(l, function (k) { return me.colonnes.findExact('cle', k) >= 0; });
                if (l.length) {
                    x.setValue(r.cle === me.AUTRES ? l : l[0]);
                }
            });
            if (me.rubriques) {
                me.champ('fiDecimale').setValue(g.decimale || '.');
                me.champ('fiDate').setValue(g.formatDate || 'jj/mm/aaaa');
                me.champ('fiSansCode').setValue(!!g.ignorerSansCode);
                me.champ('fiPrixNuls').setValue(!!g.prixNulsUg);
            }
        } finally {
            me.pose = false;
        }
    },

    /** Le reglage de l'ecran, tel qu'il est essaye et enregistre. */
    reglage: function () {
        var me = this, colonnes = {};
        Ext.each(me.rubriques, function (r) {
            var l = Ext.Array.map(Ext.Array.from(me.champ('col-' + r.cle).getValue()), function (k) {
                var c = me.colonnes.getAt(me.colonnes.findExact('cle', k));
                return c && {titre: c.get('titre'), occurrence: c.get('occurrence'), rang: c.get('rang')};
            });
            l = Ext.Array.clean(l);
            if (l.length) {
                colonnes[r.cle] = l;
            }
        });
        return {separateur: me.champ('fiSeparateur').getValue(), entete: me.champ('fiEntete').getValue(), ligneTitres: me.champ('fiLigneTitres').getValue() || 1,
            decimale: me.champ('fiDecimale').getValue(), formatDate: me.champ('fiDate').getValue(), ignorerSansCode: me.champ('fiSansCode').getValue(),
            prixNulsUg: me.champ('fiPrixNuls').getValue(), colonnes: colonnes, listeColonnes: me.listeColonnes || []};
    },

    modifie: function () {
        if (!this.pose && this.lignes.getCount()) {
            this.lignes.removeAll();
            this.etat('Réglage modifié : cliquez « Essayer » pour vérifier.', 'alerte');
        }
    },

    envoyerFichier: function (route, donnees, suite) {
        var me = this, x = new XMLHttpRequest(), d = new FormData(), demande = me.demande = (me.demande || 0) + 1;
        d.append('fichier', me.fichier, me.fichier.name);
        Ext.Object.each(donnees, function (k, v) { d.append(k, v); });
        x.open('POST', me.URL + '/' + route);
        x.timeout = 120000;
        var fin = function (o) {
            /* seule la derniere demande compte : une reponse tardive ne remet pas un ancien reglage */
            if (!me.isDestroyed && me.demande === demande) {
                me.setLoading(false);
                suite(o);
            }
        };
        x.onload = function () { fin(Ext.JSON.decode(x.responseText, true) || {success: false, msg: 'Le serveur n\'a pas pu lire le fichier.'}); };
        x.onerror = x.ontimeout = function () { fin({success: false, msg: 'Le serveur ne répond pas.'}); };
        me.setLoading('Lecture du fichier…');
        x.send(d);
    },

    /** nouveau : un autre fichier vient d'etre choisi, tout est reconnu ; sinon separateur et titres sont imposes. */
    proposer: function (nouveau) {
        var me = this;
        if (nouveau) {
            var dom = me.champ('fiFichier').fileInputEl && me.champ('fiFichier').fileInputEl.dom;
            me.fichier = dom && dom.files && dom.files.length ? dom.files[0] : null;
            if (me.fichier) {
                /* le navigateur donne « C:\\fakepath\\… » : seul le nom est utile */
                me.champ('fiFichier').setRawValue(me.fichier.name);
            }
        }
        if (!me.fichier) {
            return;
        }
        if (!me.champ('fiGrossiste').getValue()) {
            me.champ('fiFichier').reset();
            me.fichier = null;
            return me.etat('Choisissez d\'abord le grossiste.', 'erreur');
        }
        /* modele deja enregistre : son separateur et ses titres sont essayes sur le nouveau fichier */
        var impose = !nouveau || !!me.modeleId;
        var avant = me.modeleId || !nouveau ? me.reglage() : null;
        me.envoyerFichier('proposer', impose ? {separateur: me.champ('fiSeparateur').getValue(), entete: me.champ('fiEntete').getValue(), ligneTitres: me.champ('fiLigneTitres').getValue() || 1} : {}, function (o) {
            if (!o.success) {
                me.champ('fiEssayer').disable();
                return me.etat(Ext.String.htmlEncode(o.msg), 'erreur');
            }
            var g = o.reglage, perdues = [], avantN = (me.listeColonnes || []).length;
            if (me.modeleId) {
                /* un modele existant garde ses choix : seules les colonnes disparues sont signalees */
                g = Ext.apply({}, {separateur: o.reglage.separateur}, avant);
                Ext.each(me.rubriques, function (r) {
                    Ext.each((avant.colonnes || {})[r.cle] || [], function (c) {
                        if (!Ext.Array.some(o.colonnes, function (x) { return me.cleDe(x, avant.entete) === me.cleDe(c, avant.entete); })) {
                            perdues.push('« ' + Ext.String.htmlEncode(avant.entete ? c.titre : 'colonne ' + c.rang) + ' » (' + r.libelle + ')');
                        }
                    });
                });
            } else if (avant) {
                g = Ext.apply({}, {colonnes: o.reglage.colonnes, decimale: o.reglage.decimale, separateur: o.reglage.separateur}, avant);
            }
            var largeurChangee = me.modeleId && !avant.entete && avantN && avantN !== o.colonnes.length;
            me.poser(g, o.colonnes);
            me.montrerExemple(o);
            me.lignes.removeAll();
            me.champ('fiVues').setActiveTab(0);
            me.champ('fiEssayer').enable();
            me.champ('fiEnregistrer').enable();
            if (largeurChangee) {
                me.etat('Ce fichier a ' + o.colonnes.length + ' colonnes au lieu de ' + avantN + ' : une colonne a pu se décaler. Vérifiez chaque choix à gauche, puis « Essayer ».', 'erreur');
            } else if (perdues.length) {
                me.etat('Ce fichier n\'a plus : ' + perdues.join(', ') + '. Choisissez la colonne qui les remplace, puis « Essayer ».', 'erreur');
            } else if (me.modeleId) {
                me.etat('Toutes les colonnes du modèle sont dans ce fichier : cliquez « Essayer ».');
            } else {
                me.etat('Colonnes proposées d\'après le fichier : vérifiez-les à gauche, puis cliquez « Essayer ».');
            }
        });
    },

    montrerExemple: function (o) {
        var me = this, champs = Ext.Array.map(o.colonnes, function (c, i) { return 'c' + i; });
        me.champ('fiExemple').reconfigure(Ext.create('Ext.data.Store', {fields: champs, data: Ext.Array.map(o.apercu, function (l) {
                var r = {};
                Ext.each(l, function (v, i) { r['c' + i] = v; });
                return r;
            })}), Ext.Array.map(o.colonnes, function (c, i) {
            return {header: '<b>' + me.lettre(c.rang) + '</b>' + (c.titre ? ' : ' + Ext.String.htmlEncode(c.titre) : ''), dataIndex: 'c' + i, width: 120, sortable: false, menuDisabled: true,
                renderer: function (v) { return Ext.String.htmlEncode(v || ''); }};
        }));
    },

    controler: function () {
        var me = this, manque = null;
        if (!me.champ('fiNom').getValue().trim()) {
            manque = 'Donnez un nom au modèle.';
            me.champ('fiNom').focus(false, 50);
        }
        Ext.each(me.INDISPENSABLES, function (k) {
            if (!manque && !me.champ('col-' + k).getValue()) {
                manque = 'Indiquez la colonne « ' + Ext.Array.findBy(me.rubriques, function (r) { return r.cle === k; }).libelle + ' ».';
                me.champ('col-' + k).focus(false, 50);
            }
        });
        if (manque) {
            me.etat(manque, 'erreur');
        }
        return !manque;
    },

    essayer: function () {
        var me = this;
        me.envoyerFichier('essayer', {reglage: Ext.JSON.encode(me.reglage()), grossisteId: me.champ('fiGrossiste').getValue()}, function (o) {
            me.lignes.loadData(o.lignes || []);
            me.champ('fiVues').setActiveTab(1);
            var n = function (v) { return Ext.util.Format.number(v || 0, '0,000'); };
            if (!o.success) {
                return me.etat(o.msg ? Ext.String.htmlEncode(o.msg) : '<b>' + o.nbErreurs + ' erreur(s) : ce fichier serait refusé, rien ne serait importé.</b><br>'
                        + Ext.Array.map((o.erreurs || []).slice(0, 10), function (e) { return (e.ligne ? 'ligne ' + e.ligne + ' : ' : '') + Ext.String.htmlEncode(e.msg); }).join('<br>'), 'erreur');
            }
            var notes = [];
            if (o.nonReconnus) { notes.push(o.nonReconnus + ' ligne(s) à associer après l\'import (produit non reconnu)' + (me.champ('col-LOT').getValue() ? ' ; leur lot sera à saisir à la réception' : '')); }
            if (o.aVerifier) { notes.push(o.aVerifier + ' ligne(s) dont les codes désignent deux produits, à vérifier après l\'import'); }
            if (o.prixDecimaux) { notes.push(o.prixDecimaux + ' ligne(s) avec un prix à décimales, gardé sans ses décimales'); }
            if (o.absentes.length) { notes.push('absent de ce fichier : ' + Ext.String.htmlEncode(o.absentes.join(', '))); }
            if (o.sansCode) { notes.push(o.sansCode + ' ligne(s) sans code ignorée(s)'); }
            if (!o.avecPrix) { notes.push('prix manquants pris sur la fiche du produit'); }
            if (!o.enMasse) { notes.push('utilisable pour « Importer une commande », pas pour l\'import de BL en masse (il faut le n° de BL et les deux prix)'); }
            me.etat('<b>Fichier lu : ' + n(o.nbLignes) + ' lignes, ' + n(o.unites) + ' unités, ' + n(o.ug) + ' UG' + (o.avecPrix ? ', ' + n(o.montantHt) + ' HT' : '') + (o.nbBl ? ', ' + n(o.nbBl) + ' BL' : '') + '.</b>'
                    + (o.nbLignes > (o.lignes || []).length ? ' Les ' + o.lignes.length + ' premières sont affichées.' : '') + (notes.length ? '<br>' + notes.join(' ; ') + '.' : ''), notes.length ? 'alerte' : '');
        });
    },

    enregistrer: function () {
        var me = this, creation = !me.modeleId;
        me.setLoading('Enregistrement…');
        me.demander({url: me.URL + '/enregistrer', method: 'POST', jsonData: {id: me.modeleId || '', version: me.version || '', grossisteId: me.champ('fiGrossiste').getValue(), nom: me.champ('fiNom').getValue(), reglage: me.reglage()}}, function (o) {
            if (!o.success) {
                return me.etat(Ext.String.htmlEncode(o.msg), 'erreur');
            }
            me.dernierEtat = '<b>Modèle « ' + Ext.String.htmlEncode(o.nom) + ' » ' + (creation ? 'créé' : 'modifié') + '.</b> Il est proposé à l\'import dès que ce grossiste est choisi.';
            me.chargerModeles(o.id);
        });
    },

    /** La confirmation ne vaut que pour le grossiste et le modele du premier clic (contre-verification du 24/12). */
    confirmer: function (b, texte, action) {
        var me = this, vu = function () { return [me.champ('fiGrossiste').getValue(), me.modeleId, me.version].join('|'); };
        /* le bouton execute l'action de son second clic : l'etat du premier est garde sur lui, tant qu'il est arme */
        if (!b.prestigeConfirmation) {
            b.vuAuPremierClic = vu();
        }
        PrestigeConfirmation.bouton(b, texte, function () {
            if (vu() !== b.vuAuPremierClic) {
                return me.etat('Le grossiste ou le modèle a changé depuis le premier clic : rien n\'est modifié. Cliquez de nouveau.', 'alerte');
            }
            action();
        });
    },

    supprimer: function () {
        var me = this;
        me.setLoading('Suppression…');
        me.demander({url: me.URL + '/supprimer', method: 'POST', jsonData: {id: me.modeleId}}, function (o) {
            if (!o.success) {
                return me.etat(Ext.String.htmlEncode(o.msg), 'erreur');
            }
            me.chargerModeles();
        });
    }
});
