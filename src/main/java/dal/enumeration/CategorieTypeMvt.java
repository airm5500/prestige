/*
 * To change this license header, choose License Headers in Project Properties.
 * To change this template file, choose Tools | Templates
 * and open the template in the editor.
 */
package dal.enumeration;

/**
 *
 * @author Kobena
 */
public enum CategorieTypeMvt {
    VENTE, ENTREE, INVENTAIRE, DECONDITIONNEMENT, AJUSTEMENT, RETOUR, PERIME, CREATION_PRODUIT,
    // fusion de produits (13/12/2026, V8.6.1 : categorie 8) ; persiste en ORDINAL, toujours ajouter en fin
    FUSION,

}
