Ext.define('testextjs.model.Grossiste', {
    extend: 'Ext.data.Model',
    fields: [
    {
        name: 'lg_GROSSISTE_ID',
        type: 'string'
    },
    {
        name: 'str_LIBELLE',
        type: 'string'
    },
    {
        name: 'str_CODE',
        type: 'string'
    },
    {
        name: 'str_DESCRIPTION',
        type: 'string'
    },    
    {
        name: 'str_ADRESSE_RUE_1',
        type: 'string'
    },
    {
        name: 'str_ADRESSE_RUE_2',
        type: 'string'
    },
    {
        name: 'str_CODE_POSTAL',
        type: 'string'
    },
    {
        name: 'str_BUREAU_DISTRIBUTEUR',
        type: 'string'
    },
    {
        name: 'str_MOBILE',
        type: 'string'
    },
    {
        name: 'str_TELEPHONE',
        type: 'string'
    },
    {
        name: 'int_DELAI_REGLEMENT_AUTORISE',
        type: 'string'
    },

     {
        name: 'dbl_CHIFFRE_DAFFAIRE',
        type: 'string'
    },
    {
        name: 'lg_TYPE_REGLEMENT_ID',
        type: 'string'
    },
    {
        name: 'lg_VILLE_ID',
        type: 'string'
    },
    {
        name: 'str_STATUT',
        type: 'string'
    },
    {
        name: 'dt_CREATED',
        type: 'string'
    },
    {
        name: 'dt_UPDATED',
        type: 'string'
    },
    {
        name: 'int_DELAI_REAPPROVISIONNEMENT',
        type: 'int'
    },
    {
        name: 'int_COEF_SECURITY',
        type: 'int'
    },
    {
        name: 'groupeId',
        type: 'string'
    },
     {
        name: 'idrepartiteur',
        type: 'string'
    },
    {
        name: 'str_URL_PHARMAML',
        type: 'string'
    },
    /* PharmaML : versions et adresse de secours (sans ces champs, la fiche ne les recevait pas) */
    {
        name: 'str_PHARMAML_VERSION_INFO',
        type: 'string'
    },
    {
        name: 'str_PHARMAML_VERSION_CMDE',
        type: 'string'
    },
    {
        name: 'str_URL_PHARMAML_SECOURS',
        type: 'string'
    },
    {
        name: 'str_PHARMAML_CONTROLE',
        type: 'string'
    },
    {
        name: 'cle_definie',
        type: 'boolean'
    },
    {
        name: 'cle_longueur',
        type: 'int'
    },
    {
        name: 'int_PHARMAML_DISPO',
        type: 'boolean',
        defaultValue: true
    },
    /* plan du 17/12, point 7 : frais d'expedition */
    {
        name: 'bool_FRAIS_EXPEDITION',
        type: 'boolean',
        defaultValue: false
    },
    {
        name: 'str_CODE_FRAIS_EXPEDITION',
        type: 'string'
    },
    {
        name: 'str_CODE_RECEPTEUR_PHARMA',
        type: 'string'
    },
    {
        name: 'str_ID_RECEPTEUR_PHARMA',
        type: 'string'
    },
    {
        name: 'str_OFFICINE_ID',
        type: 'string'
    },


    {
        name: 'int_DATE_BUTOIR_ARTICLE',
        type: 'int'
    }, {name: 'BTNDELETE', type: 'boolean'}
    ]
});
