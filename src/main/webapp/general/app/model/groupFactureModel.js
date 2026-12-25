/* global Ext */

Ext.define('testextjs.model.groupFactureModel', {
    extend: 'Ext.data.Model',
    fields: [
         {
            name: 'lg_GROUPE_ID',
            type: 'string'
        },
        {
            name: 'str_LIB',
            type: 'string'
        },
        {
            name: 'NBFACTURES',
            type: 'int'
        },
        {
            name: 'AMOUNT',
            type: 'number'
        },
        {
            name: 'CODEFACTURE',
            type: 'string'
        }
        ,{
            name: 'DATECREATION',
            type: 'string'
        }
        ,{
            name: 'STATUT',
            type: 'string'
        }
        ,{
            name: 'ids',
            type: 'string'
        },
        {
            name: 'MONTANTRESTANT',
            type: 'number'
        },
        {
            name: 'AMOUNTPAYE',
            type: 'number'
        },
         {
            name: 'ACTION_REGLER_FACTURE',
            type: 'boolean'
        },
        {
            // nombre de factures du groupe deja certifiees a la FNE (certification ou avoir)
            name: 'NB_CERTIFIEES',
            type: 'int'
        },
        {
            // meme nombre sur le compte de test (mode Test de la FNE)
            name: 'NB_CERTIFIEES_TEST',
            type: 'int'
        },
        {
            name: 'AUTORISATION_AVOIR_FNE',
            type: 'boolean'
        }
    ]
});



