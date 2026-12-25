/* global Ext, PrestigeConfirmation */

/*
 * Configuration des fichiers grossiste (demande du 23/12) : onglet « Fichiers d'exportation » du menu Grossiste.
 *  - un reglage par grossiste : colonnes, ordre, titres, separateur, CSV ou Excel ;
 *  - l'apercu montre le debut du vrai fichier, sur la derniere commande de ce grossiste (rien n'est ecrit) ;
 *  - « Exporter CSV » d'une commande utilise ce reglage ; sans reglage, le fichier habituel (code ; quantite).
 * Confirmation dans les boutons, aucune fenetre surgissante. Regles : fileupload.ModeleExport.
 */
Ext.define('testextjs.view.configmanagement.grossiste.FichiersExport', {
    extend: 'Ext.panel.Panel',
    xtype: 'grossistefichiersexport',
    requires: ['Ext.grid.plugin.CellEditing'],
    layout: 'border',
    border: false,
    header: false,
    URL: '../api/v1/grossiste-fichiers/export',

    initComponent: function () {
        var me = this;
        if (!document.getElementById('fe-style')) {
            Ext.util.CSS.createStyleSheet('.x-toolbar.fi-barre{margin:0 0 2px 0 !important;padding:4px 8px !important}'
                    + '.fe-act{display:inline-block;min-width:24px;padding:2px 4px;cursor:pointer;text-align:center;color:#334155}.fe-act:hover{background:#e2e8f0}.fe-inactif{color:#cbd5e1;cursor:default}'
                    + '.fe-texte{margin:0;font:12px Consolas,monospace;white-space:pre}.fe-table{border-collapse:collapse;font-size:12px}.fe-table td{border:1px solid #cbd5e1;padding:2px 6px;white-space:nowrap}', 'fe-style');
        }
        me.donnees = Ext.create('Ext.data.Store', {fields: ['cle', 'libelle', 'titre'], data: []});
        me.colonnes = Ext.create('Ext.data.Store', {fields: ['donnee', 'titre', 'texte'], data: []});
        var grossistes = Ext.create('Ext.data.Store', {
            fields: ['id', 'libelle'], pageSize: 99999,
            proxy: {type: 'ajax', url: '../api/v1/common/grossiste', reader: {type: 'json', root: 'data', totalProperty: 'total'}},
            listeners: {load: function (s) {
                    s.remove(s.queryBy(function (r) { return r.get('id') === 'ALL'; }).getRange());
                }}
        });
        var liste = function (id, libelle, largeurLibelle, largeur, l) {
            return {xtype: 'combobox', itemId: id, fieldLabel: libelle, labelWidth: largeurLibelle, width: largeur, editable: false, queryMode: 'local', valueField: 'v', displayField: 't', value: l[0].v,
                store: Ext.create('Ext.data.Store', {fields: ['v', 't'], data: l}), listeners: {change: function () { me.modifie(); }}};
        };
        var action = function (cle, signe, aide, inactif) {
            return '<span class="fe-act' + (inactif ? ' fe-inactif' : '') + '" role="button" data-act="' + cle + '" title="' + aide + '">' + signe + '</span>';
        };
        Ext.apply(me, {
            dockedItems: [{
                    xtype: 'toolbar', dock: 'top', cls: 'fi-barre', items: [
                        {xtype: 'combobox', itemId: 'feGrossiste', fieldLabel: 'Grossiste', labelWidth: 62, store: grossistes, valueField: 'id', displayField: 'libelle',
                            queryMode: 'remote', minChars: 2, forceSelection: true, flex: 1, emptyText: 'Choisir le grossiste…', pageSize: 0,
                            listConfig: {getInnerTpl: function () { return '{libelle:htmlEncode}'; }},
                            listeners: {select: function () { me.charger(); }}},
                        liste('feFormat', 'Fichier', 46, 160, [{v: 'CSV', t: 'CSV'}, {v: 'EXCEL', t: 'Excel (.xls)'}]),
                        liste('feSeparateur', 'Séparateur', 70, 205, [{v: ';', t: 'Point-virgule'}, {v: ',', t: 'Virgule'}, {v: 'TAB', t: 'Tabulation'}, {v: '|', t: 'Barre |'}]),
                        {xtype: 'checkbox', itemId: 'feEntete', boxLabel: 'Ligne de titres', margin: '0 4 0 8', listeners: {change: function () { me.modifie(); }}}
                    ]
                }, {
                    xtype: 'toolbar', dock: 'top', cls: 'fi-barre', items: [
                        {xtype: 'combobox', itemId: 'feAjouter', fieldLabel: 'Ajouter une colonne', labelWidth: 126, labelStyle: 'white-space:nowrap', flex: 1, store: me.donnees, valueField: 'cle', displayField: 'libelle', queryMode: 'local',
                            editable: false, disabled: true, emptyText: 'Choisir l\'information à ajouter…',
                            listeners: {select: function (c, l) {
                                    me.colonnes.add({donnee: l[0].get('cle'), titre: l[0].get('titre'), texte: ''});
                                    Ext.defer(function () { c.clearValue(); }, 1);
                                    me.modifie();
                                }}},
                        liste('feDate', 'Dates', 40, 170, [{v: 'jj/mm/aaaa', t: '31/12/2027'}, {v: 'aaaammjj', t: '20271231'}, {v: 'aaaa-mm-jj', t: '2027-12-31'}, {v: 'jjmmaaaa', t: '31122027'}]),
                        liste('feEncodage', 'Accents', 52, 230, [{v: 'UTF-8', t: 'UTF-8 (habituel)'}, {v: 'WINDOWS-1252', t: 'Windows (ANSI)'}])
                    ]
                }, {
                    xtype: 'toolbar', dock: 'bottom', items: ['->',
                        {xtype: 'button', itemId: 'feRetirer', text: 'Revenir au fichier habituel', disabled: true, handler: function (b) {
                                me.confirmer(b, 'Confirmer le retour ?', 'retirer');
                            }},
                        {xtype: 'button', itemId: 'feEnregistrer', text: 'Enregistrer', cls: 'btn-primary', disabled: true, handler: function (b) {
                                me.confirmer(b, 'Confirmer l\'enregistrement ?', 'enregistrer');
                            }}
                    ]
                }, {xtype: 'toolbar', dock: 'bottom', items: [{xtype: 'component', itemId: 'feEtat', flex: 1, html: 'Choisissez un grossiste : le réglage s\'applique à « Exporter CSV » de ses commandes.'}]}],
            items: [{
                    region: 'center', xtype: 'gridpanel', itemId: 'feColonnes', title: 'Colonnes du fichier, dans l\'ordre', columnLines: true, store: me.colonnes, minWidth: 420,
                    plugins: [Ext.create('Ext.grid.plugin.CellEditing', {clicksToEdit: 1, listeners: {
                                beforeedit: function (e, x) { return x.field !== 'texte' || x.record.get('donnee') === 'TEXTE'; },
                                edit: function (e, x) { if (x.value !== x.originalValue) { me.modifie(); } }}})],
                    columns: {defaults: {sortable: false, menuDisabled: true}, items: [
                            {header: 'N°', width: 50, align: 'right', renderer: function (v, m, r, i) { return i + 1; }},
                            {header: 'Information', dataIndex: 'donnee', flex: 3, minWidth: 130, renderer: function (v, m) {
                                    var d = me.donnees.getAt(me.donnees.findExact('cle', v)), t = Ext.String.htmlEncode(d ? d.get('libelle') : v);
                                    m.tdAttr = 'title="' + t + '"';
                                    return t;
                                }},
                            {header: 'Titre', dataIndex: 'titre', flex: 2, minWidth: 90, renderer: function (v) { return Ext.String.htmlEncode(v || ''); }, editor: {xtype: 'textfield', maxLength: 60, enforceMaxLength: true}},
                            {header: 'Texte fixe', dataIndex: 'texte', flex: 2, minWidth: 90, editor: {xtype: 'textfield', maxLength: 60, enforceMaxLength: true}, renderer: function (v, m, r) {
                                    return r.get('donnee') !== 'TEXTE' ? '<span style="color:#cbd5e1">—</span>' : v ? Ext.String.htmlEncode(v) : '<i style="color:#64748b">vide</i>';
                                }},
                            {header: 'Ordre', itemId: 'feActions', width: 100, renderer: function (v, m, r, i) {
                                    return action('haut', '▲', 'Monter', i === 0) + action('bas', '▼', 'Descendre', i === me.colonnes.getCount() - 1) + action('oter', '✕', 'Retirer cette colonne');
                                }}]},
                    viewConfig: {emptyText: 'Choisissez un grossiste.', deferEmptyText: false, markDirty: false},
                    listeners: {cellclick: function (v, td, ci, r, tr, i, e) {
                            var s = e.getTarget('.fe-act');
                            if (s) {
                                me.deplacer(s.getAttribute('data-act'), i);
                            }
                        }}
                }, {
                    region: 'east', xtype: 'panel', itemId: 'feApercuCadre', title: 'Aperçu', width: '46%', split: true, autoScroll: true, bodyPadding: 8, items: [{xtype: 'component', itemId: 'feApercu', html: ''}]
                }]
        });
        me.callParent(arguments);
        me.relire = Ext.Function.createBuffered(function () { me.apercu(); }, 300);
    },

    champ: function (id) { return this.down('#' + id); },

    etat: function (texte, ton) {
        this.champ('feEtat').update('<div style="max-height:60px;overflow:auto;color:' + ({erreur: '#b91c1c', alerte: '#b45309'}[ton] || '#166534') + '">' + texte + '</div>');
        this.doLayout();
    },

    demander: function (route, donnees, suite) {
        var me = this;
        Ext.Ajax.request(Ext.apply({url: me.URL + route, timeout: 60000, callback: function (o, ok, rep) {
                if (!me.isDestroyed) {
                    suite(Ext.JSON.decode(rep.responseText || '', true) || {success: false, msg: 'Le serveur ne répond pas : rien n\'a été modifié.'});
                }
            }}, donnees));
    },

    /** Depuis un autre onglet : meme grossiste. */
    ouvrir: function (id, libelle) {
        var c = this.champ('feGrossiste');
        c.getStore().loadData([{id: id, libelle: libelle}]);
        c.setValue(id);
        delete c.lastQuery;
        this.charger();
    },

    charger: function (message) {
        var me = this, g = me.champ('feGrossiste').getValue();
        /* une seule lecture compte, la derniere ; aucun apercu tant qu'elle n'est pas finie */
        var lecture = me.lecture = (me.lecture || 0) + 1;
        me.pret = false;
        me.demande = (me.demande || 0) + 1;
        Ext.each(['feRetirer', 'feEnregistrer', 'feAjouter'], function (x) { me.champ(x).disable(); });
        me.colonnes.removeAll();
        me.champ('feApercu').update('');
        if (!g) {
            return;
        }
        me.demander('', {method: 'GET', params: {grossisteId: g}}, function (o) {
            if (me.lecture !== lecture) {
                return;
            }
            if (!o.success) {
                return me.etat(Ext.String.htmlEncode(o.msg), 'erreur');
            }
            me.version = o.version;
            me.donnees.loadData(o.donnees);
            me.pose = true;
            try {
                me.champ('feFormat').setValue(o.reglage.format);
                me.champ('feSeparateur').setValue(o.reglage.separateur);
                me.champ('feEntete').setValue(!!o.reglage.entete);
                me.champ('feEncodage').setValue(o.reglage.encodage);
                me.champ('feDate').setValue(o.reglage.formatDate);
                me.colonnes.loadData(o.reglage.colonnes);
            } finally {
                me.pose = false;
            }
            me.change = false;
            me.pret = true;
            me.champ('feAjouter').enable();
            me.champ('feRetirer').setDisabled(!o.regle);
            me.etat(message || (o.regle ? 'Ce grossiste a son propre fichier d\'exportation.' : 'Pas de réglage pour ce grossiste : le fichier habituel (code ; quantité) est utilisé.'));
            me.accorder();
            me.apercu();
        });
    },

    reglage: function () {
        var me = this;
        return {format: me.champ('feFormat').getValue(), separateur: me.champ('feSeparateur').getValue(), entete: me.champ('feEntete').getValue(), encodage: me.champ('feEncodage').getValue(),
            formatDate: me.champ('feDate').getValue(), colonnes: Ext.Array.map(me.colonnes.getRange(), function (r) {
                return {donnee: r.get('donnee'), titre: r.get('titre') || '', texte: r.get('texte') || ''};
            })};
    },

    /** Separateur et accents n'ont pas de sens dans un classeur Excel. */
    accorder: function () {
        var excel = this.champ('feFormat').getValue() === 'EXCEL';
        this.champ('feSeparateur').setDisabled(excel);
        this.champ('feEncodage').setDisabled(excel);
    },

    deplacer: function (action, i) {
        var s = this.colonnes, j = action === 'haut' ? i - 1 : i + 1, r = s.getAt(i);
        if (action !== 'oter' && (j < 0 || j >= s.getCount())) {
            return;
        }
        s.remove(r);
        if (action !== 'oter') {
            s.insert(j, r);
        }
        this.champ('feColonnes').getView().refresh();
        this.modifie();
    },

    modifie: function () {
        if (!this.pose && this.pret) {
            this.accorder();
            /* pas d'enregistrement avant que le serveur ait accepte ce reglage dans l'apercu */
            this.champ('feEnregistrer').disable();
            this.demande = (this.demande || 0) + 1;
            this.change = true;
            this.relire();
        }
    },

    apercu: function () {
        if (!this.pret) {
            return;
        }
        var me = this, g = me.champ('feGrossiste').getValue(), demande = me.demande = (me.demande || 0) + 1, change = me.change;
        me.change = false;
        me.demander('/apercu', {method: 'POST', jsonData: {grossisteId: g, reglage: me.reglage()}}, function (o) {
            if (me.demande !== demande) {
                return;
            }
            var h = Ext.String.htmlEncode;
            if (!o.success) {
                me.champ('feApercu').update('');
                return me.etat(h(o.msg), 'erreur');
            }
            me.champ('feApercuCadre').setTitle(o.exemple ? 'Aperçu (exemple inventé : aucune commande)' : 'Aperçu : commande ' + h(o.commande) + ', ' + o.affichees + ' produit(s) sur ' + o.total);
            me.champ('feApercu').update(o.excel ? '<table class="fe-table">' + Ext.Array.map(o.tableau, function (l) {
                return '<tr>' + Ext.Array.map(l, function (v) { return '<td' + (Ext.isNumber(v) ? ' style="text-align:right"' : '') + '>' + h(String(v)) + '</td>'; }).join('') + '</tr>';
            }).join('') + '</table>' : '<pre class="fe-texte">' + h(o.texte) + '</pre>');
            me.champ('feApercuCadre').doLayout();
            var notes = (o.sansCode ? ' Attention : ' + o.sansCode + ' produit(s) de cette commande n\'ont pas le code choisi.' : '')
                    + (o.perdus ? ' Attention : ' + h(o.perdus) + ' n\'existe pas en Windows (ANSI) et devient « ? » : choisissez UTF-8 pour le garder.' : '');
            if (change) {
                me.champ('feEnregistrer').enable();
                me.etat('Réglage modifié, pas encore enregistré.' + notes, 'alerte');
            } else if (notes) {
                me.etat(notes, 'alerte');
            }
        });
    },

    /** La confirmation ne vaut que pour ce qui etait a l'ecran au premier clic : autre grossiste, autre clic. */
    confirmer: function (b, texte, route) {
        var me = this, vu = function () { return Ext.JSON.encode([me.champ('feGrossiste').getValue(), me.version, me.reglage()]); };
        /* le bouton execute l'action de son second clic : l'etat du premier est garde sur lui, tant qu'il est arme */
        if (!b.prestigeConfirmation) {
            b.vuAuPremierClic = vu();
        }
        PrestigeConfirmation.bouton(b, texte, function () {
            if (vu() !== b.vuAuPremierClic) {
                return me.etat('Le grossiste ou le réglage a changé depuis le premier clic : rien n\'est modifié. Cliquez de nouveau.', 'alerte');
            }
            me.envoyer(route);
        });
    },

    envoyer: function (route) {
        var me = this, g = me.champ('feGrossiste').getValue(), corps = {grossisteId: g, version: me.version || ''};
        if (route === 'enregistrer') {
            corps.reglage = me.reglage();
        }
        me.setLoading('Enregistrement…');
        me.demander('/' + route, {method: 'POST', jsonData: corps}, function (o) {
            me.setLoading(false);
            if (!o.success) {
                return me.etat(Ext.String.htmlEncode(o.msg), 'erreur');
            }
            me.charger(route === 'enregistrer' ? '<b>Réglage enregistré.</b> « Exporter CSV » l\'utilise pour les commandes de ce grossiste.' : '<b>Réglage retiré.</b> Le fichier habituel (code ; quantité) est de nouveau utilisé.');
        });
    }
});
