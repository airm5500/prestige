/* global Ext */

Ext.define('testextjs.model.AbcProduit', {
    extend: 'Ext.data.Model',
    fields: [
        {name: 'produitId', type: 'string'},
        {name: 'cip', type: 'string'},
        {name: 'ean', type: 'string'},
        {name: 'libelle', type: 'string'},
        {name: 'classe', type: 'string'},
        {name: 'famille', type: 'string'},
        {name: 'rayon', type: 'string'},
        {name: 'codeGeoArticle', type: 'string'},
        {name: 'grossisteId', type: 'string'},
        {name: 'stockDisponible', type: 'int'},
        {name: 'stockReserve', type: 'int'},
        {name: 'stockTotal', type: 'int'},
        {name: 'seuilMini', type: 'int'},
        {name: 'quantiteReappro', type: 'int'},
        {name: 'quantiteVendue', type: 'number'},
        {name: 'chiffreAffaires', type: 'number'},
        {name: 'marge', type: 'number'},
        {name: 'partPourcentage', type: 'number'},
        {name: 'cumulPourcentage', type: 'number'},
        {name: 'q1', type: 'int'},
        {name: 'q2', type: 'int'},
        {name: 'q3', type: 'int'},
        {name: 'uniteCalcul', type: 'string'},
        /* plan du 08/12, point 6 : classe enregistree sur la fiche et sens si la classification etait appliquee */
        {name: 'classeEnregistree', type: 'string'},
        {name: 'siApplique', type: 'string'},
        /* champs additionnels renvoyes par la grille feuille de match uniquement */
        {name: 'freqM0', type: 'number', defaultValue: 0},
        {name: 'qteM0', type: 'number', defaultValue: 0},
        {name: 'objectifStatut', type: 'string'},
        /* Retour du 09/09 : achats de la periode et unites gratuites. */
        {name: 'qteAchetee', type: 'number', defaultValue: 0},
        {name: 'ug', type: 'number', defaultValue: 0},
        {name: 'freqAchat', type: 'number', defaultValue: 0}
    ]
});
