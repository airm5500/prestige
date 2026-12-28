Ext.define('testextjs.model.TSuggestionOrderDetails', {
    extend: 'Ext.data.Model',
    fields: [
        {
            name: 'lg_SUGGESTION_ORDER_DETAILS_ID',
            type: 'string'
        },
        {
            name: 'lg_FAMILLE_ID',
            type: 'string'
        },
        {
            name: 'str_FAMILLE_NAME',
            type: 'string'
        },
        /* plan du 21/11, point 4.5 */
        {
            name: 'str_CLASSE_ABC',
            type: 'string'
        },
        {
            name: 'str_FAMILLE_CIP',
            type: 'string'
        },
        {
            name: 'int_NUMBER',
            type: 'string'
        },
        {
            name: 'int_SEUIL',
            type: 'string'
        },
        {
            /* Colisage du produit (plan d'octobre 1.6, informatif) */
            name: 'int_COLISAGE',
            type: 'string'
        },
        {
            name: 'int_STOCK',
            type: 'string'
        },
        /* journaux d'appaul du 22/12 : produit desactive, sans stock actif ; la ligne etait cachee */
        {
            name: 'sansStockActif',
            type: 'boolean'
        },
        {
            name: 'produitDesactive',
            type: 'boolean'
        },
        /* plan du 06/11, point 12 : stock du magasin de reserve (colonne RES) */
        {
            name: 'int_STOCK_RESERVE',
            type: 'string'
        },
        {
            name: 'int_RESTE',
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
            name: 'str_STATUT',
            type: 'string'
        }, {
            name: 'lg_GROSSISTE_ID',
            type: 'string'
        }, {
            name: 'lg_SUGGESTION_ORDER_ID',
            type: 'string'

        }, {
            name: 'int_DATE_BUTOIR_ARTICLE',
            type: 'string'

        },
        {
            name: 'lg_FAMILLE_PRIX_VENTE',
            type: 'int'
        },
        {
            name: 'lg_FAMILLE_PRIX_ACHAT',
            type: 'int'
        },
        {
            name: 'int_ACHAT',
            type: 'String'
        },
        {
            name: 'int_VENTE',
            type: 'string'
        },
        {
            name: 'str_CODE_ARTICLE',
            type: 'string'
        },
        {
            name: 'int_PAF_SUGG',
            type: 'int'
        },
        {
            name: 'int_PRIX_REFERENCE',
            type: 'int'
        },
        {
            name: 'int_QTE_REASSORT',
            type: 'int'
        },
        
        //code ajouté
        {
            name: 'int_NUMBER_AVAILABLE',
            type: 'string'
        },
        {
            name: 'lg_CODE_GESTION_ID',
            type: 'string'
        },
        {
            name: 'int_STOCK_REAPROVISONEMENT',
            type: 'string'
        },
        {
            name: 'int_QTE_REAPPROVISIONNEMENT',
            type: 'string'
        },
        {
            name: 'str_CODE_REMISE',
            type: 'string'
        },
        {
            name: 'lg_TYPEETIQUETTE_ID',
            type: 'string'
        },
        {
            name: 'dt_LAST_INVENTAIRE',
            type: 'string'
        },
        {
            name: 'dt_LAST_ENTREE',
            type: 'string'
        },
        {
            name: 'dt_LAST_VENTE',
            type: 'string'
        },
        {
            name: 'lg_CODE_TVA_ID',
            type: 'string'
        },
        {
            name: 'int_T',
            type: 'string'
        },
        {
            name: 'str_CODE_TAUX_REMBOURSEMENT',
            type: 'string'
        },
        {
            name: 'lg_CODE_ACTE_ID',
            type: 'string'
        },
        {
            name: 'int_TAUX_MARQUE',
            type: 'string'
        },
        {
            name: 'int_PAF',
            type: 'string'
        },
        {
            name: 'int_PAT',
            type: 'string'
        },
        {
            name: 'int_PRICE_TIPS',
            type: 'string'
        },
        {
            name: 'int_PRICE',
            type: 'string'
        },
        {
            name: 'lg_FAMILLEARTICLE_ID',
            type: 'string'
        },
        {
            name: 'lg_ZONE_GEO_ID',
            type: 'string'
        },
        {
            name: 'str_DESCRIPTION',
            type: 'string'
        },
        {
            name: 'int_CIP',
            type: 'string'
        },
        {
            name: 'int_NUMBERDETAIL',
            type: 'int'
        },
        {
            name: 'int_EAN13',
            type: 'string'
        },
        {
            name: 'int_VALUE0',
            type: 'int'
        },{
            name: 'int_VALUE1',
            type: 'int'
        },
        {
            name: 'int_VALUE2',
            type: 'int'
        },
        {
            name: 'int_VALUE3',
            type: 'int'
        },
        {
            name: 'FLAG',
            type: 'boolean'
        },
         {
            name: 'STATUS',
            type: 'int'
        },
        {
            name: 'bool_DECONDITIONNE_EXIST',
            type: 'int'
        }
        ,
        {
            name: 'produitState',
            type: 'auto'
        },
        /* plan du 17/12, point 2 : stock des articles detail, pour la bulle « i » */
        {
            name: 'int_STOCK_DETAIL',
            type: 'auto'
        },
        {
            name: 'detailStock',
            type: 'auto'
        }
    ]
});
