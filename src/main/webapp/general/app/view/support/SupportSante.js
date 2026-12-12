/* global Ext */

Ext.define('testextjs.view.support.SupportSante', {
    extend: 'Ext.panel.Panel',
    xtype: 'supportsante',
    frame: true,
    title: 'Centre de Support - Santé application',
    iconCls: 'icon-grid',
    width: '90%',
    height: 'auto',
    minHeight: 570,
    cls: 'custompanel',
    autoScroll: true,
    bodyPadding: 15,
    tbar: [
        {
            xtype: 'button',
            itemId: 'btnActualiser',
            text: 'Actualiser'
        },
        '-',
        {
            xtype: 'button',
            itemId: 'btnCoherence',
            text: 'Lancer les contrôles de cohérence'
        },
        '-',
        {
            xtype: 'button',
            itemId: 'btnExportDiag',
            text: 'Exporter le diagnostic'
        },
        '-',
        {
            xtype: 'button',
            itemId: 'btnDiagPoste',
            text: 'Diagnostic du poste'
        },
        {
            xtype: 'button',
            itemId: 'btnDiagPosteFichier',
            text: 'Télécharger le diagnostic du poste',
            hidden: true
        }
    ],
    items: [
        {
            xtype: 'component',
            itemId: 'santeContent',
            html: '<p>Chargement des indicateurs . . .</p>'
        },
        {
            xtype: 'component',
            itemId: 'posteContent',
            html: ''
        }
    ]
});
