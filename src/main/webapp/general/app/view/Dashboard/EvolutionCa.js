/* global Ext */

/*
 * Plan du 03/12, point 22 : « Évolution du CA » du tableau de bord pharmacien. Ouverte au clic seulement (rien n'est
 * calculé avant), en lecture seule : courbe du CA net par jour, barres du nombre de clients, taux d'évolution par
 * rapport aux mêmes jours de la semaine précédente. Le lundi, la semaine écoulée ; les autres jours, la semaine en
 * cours. Les chiffres sont ceux du tableau de bord (même calcul côté serveur).
 */
Ext.define('testextjs.view.Dashboard.EvolutionCa', {
    extend: 'Ext.window.Window',
    xtype: 'evolutionca',
    requires: ['Ext.chart.*'],
    title: 'Évolution du CA',
    modal: true,
    layout: {type: 'vbox', align: 'stretch'},
    bodyPadding: 8,
    closeAction: 'destroy',

    initComponent: function () {
        var me = this, vue = Ext.getBody().getViewSize();
        // menus par paire (reponse du 19/12) : ouverte depuis la copie « tout compris », elle le dit dans son titre
        if (me.sansCoches === false) {
            me.title = 'Évolution du CA tout compris';
        }
        me.width = Math.min(1100, vue.width - 40);
        me.height = Math.min(620, vue.height - 30);
        me.store = Ext.create('Ext.data.Store', {
            fields: ['date', 'libelle', 'dateAvant', 'compte',
                {name: 'ca', type: 'float', useNull: true}, {name: 'caAvant', type: 'float'},
                {name: 'clients', type: 'int', useNull: true}, {name: 'clientsAvant', type: 'int'},
                {name: 'taux', type: 'float', useNull: true}, {name: 'tauxClients', type: 'float', useNull: true}]
        });
        var nombre = function (v) {
            return v === null || v === undefined ? '' : Ext.util.Format.number(v, '0,000');
        };
        me.items = [{
                xtype: 'component', itemId: 'synthese', margin: '0 0 6 0', html: 'Chargement…'
            }, {
                xtype: 'chart', itemId: 'courbe', flex: 1, minHeight: 200, animate: true, shadow: false, store: me.store,
                legend: {position: 'bottom'},
                axes: [{type: 'Numeric', position: 'left', fields: ['ca', 'caAvant'], title: 'CA net', minimum: 0,
                        grid: true, label: {renderer: nombre}},
                    {type: 'Numeric', position: 'right', fields: ['clients'], title: 'Clients', minimum: 0,
                        label: {renderer: nombre}},
                    {type: 'Category', position: 'bottom', fields: ['libelle']}],
                series: [{type: 'column', axis: 'right', xField: 'libelle', yField: 'clients', title: 'Clients',
                        style: {opacity: 0.35}, renderer: function (s, r, a) {
                            return Ext.apply(a, {fill: '#7f8c8d'});
                        },
                        tips: {trackMouse: true, width: 210, renderer: function (r) {
                                this.setTitle(r.get('libelle') + ' : ' + nombre(r.get('clients')) + ' clients<br>semaine précédente : '
                                        + nombre(r.get('clientsAvant')));
                            }}},
                    {type: 'line', axis: 'left', xField: 'libelle', yField: 'caAvant', title: 'CA semaine précédente',
                        style: {stroke: '#95a5a6', 'stroke-width': 2, 'stroke-dasharray': '6 4'},
                        markerConfig: {type: 'circle', radius: 3, fill: '#95a5a6'}},
                    {type: 'line', axis: 'left', xField: 'libelle', yField: 'ca', title: 'CA net', smooth: false,
                        style: {stroke: '#1f6fb2', 'stroke-width': 3}, markerConfig: {type: 'circle', radius: 5, fill: '#1f6fb2'},
                        highlight: true, tips: {trackMouse: true, width: 240, renderer: function (r) {
                                this.setTitle(r.get('libelle') + ' : ' + nombre(r.get('ca')) + ' F<br>semaine précédente : '
                                        + nombre(r.get('caAvant')) + ' F<br>évolution : ' + me.taux(r.get('taux'), true));
                            }}}]
            }, {
                xtype: 'grid', itemId: 'detail', height: 215, store: me.store, columnLines: true, disableSelection: true,
                columns: [
                    {text: 'Jour', dataIndex: 'libelle', flex: 1},
                    {text: 'CA net', dataIndex: 'ca', flex: 1, align: 'right', renderer: nombre},
                    {text: 'CA semaine préc.', dataIndex: 'caAvant', flex: 1, align: 'right', renderer: nombre},
                    {text: 'Évolution CA', dataIndex: 'taux', flex: 1, align: 'right', renderer: function (v, m, r) {
                            return r.get('compte') ? me.taux(v, true) : '';
                        }},
                    {text: 'Clients', dataIndex: 'clients', flex: 0.8, align: 'right', renderer: nombre},
                    {text: 'Clients sem. préc.', dataIndex: 'clientsAvant', flex: 1, align: 'right', renderer: nombre},
                    {text: 'Évolution clients', dataIndex: 'tauxClients', flex: 1, align: 'right', renderer: function (v, m, r) {
                            return r.get('compte') ? me.taux(v, true) : '';
                        }}]
            }];
        me.buttons = [{text: 'Fermer', itemId: 'fermer', handler: function () {
                    me.close();
                }}];
        me.callParent(arguments);
        me.on('afterrender', me.charger, me);
    },

    /** Taux affiché en %, une décimale, signe et couleur ; « — » sans référence (semaine précédente à 0). */
    taux: function (v, couleur) {
        if (v === null || v === undefined || isNaN(v)) {
            return '<span style="color:#7f8c8d">—</span>';
        }
        var p = Math.round(v * 1000) / 10, t = (p > 0 ? '+' : '') + Ext.util.Format.number(p, '0.0') + ' %';
        return couleur ? '<span style="font-weight:700;color:' + (p > 0 ? '#1e8449' : (p < 0 ? '#c0392b' : '#555')) + '">' + t + '</span>' : t;
    },

    charger: function () {
        var me = this;
        me.setLoading('Calcul du CA…');
        Ext.Ajax.request({
            // menus par paire du 18/12 : meme version du chiffre que le tableau de bord qui l'ouvre
            url: '../api/v1/tableau-board/evolution-ca', method: 'GET',
            params: Ext.apply(me.jour ? {jour: me.jour} : {}, {sansCoches: me.sansCoches !== false}), timeout: 600000,
            success: function (response) {
                me.setLoading(false);
                var r = Ext.JSON.decode(response.responseText, true) || {};
                if (!r.success) {
                    me.down('#synthese').update('<span style="color:#c0392b">' + Ext.String.htmlEncode(r.msg || 'Calcul impossible.') + '</span>');
                    return;
                }
                me.donnees = r;
                me.store.loadData(r.jours);
                var f = function (d) {
                    return Ext.Date.format(Ext.Date.parse(d, 'Y-m-d'), 'd/m/Y');
                };
                me.down('#synthese').update('<div style="font-size:13px;line-height:1.6">'
                        + (r.semaineEcoulee ? 'Semaine écoulée' : 'Semaine en cours') + ' du ' + f(r.debut) + ' au ' + f(r.fin)
                        + ' : <b>CA net ' + Ext.util.Format.number(r.ca, '0,000') + ' F</b> (' + me.taux(r.taux, true)
                        + ' par rapport aux mêmes jours de la semaine précédente : ' + Ext.util.Format.number(r.caAvant, '0,000') + ' F)'
                        + ' &nbsp;·&nbsp; <b>' + Ext.util.Format.number(r.clients, '0,000') + ' clients</b> (' + me.taux(r.tauxClients, true)
                        + ', contre ' + Ext.util.Format.number(r.clientsAvant, '0,000') + ')</div>');
            },
            failure: function () {
                me.setLoading(false);
                me.down('#synthese').update('<span style="color:#c0392b">Le serveur ne répond pas.</span>');
            }
        });
    }
});
